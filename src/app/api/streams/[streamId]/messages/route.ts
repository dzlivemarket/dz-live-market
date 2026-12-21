import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ streamId: string }> };
const messageSchema = z.object({ body: z.string().trim().min(1).max(500) }).strict();

export async function GET(_request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const { streamId } = await context.params;
  const stream = await prisma.liveStream.findFirst({
    where: { id: streamId, status: 'LIVE', seller: { status: 'APPROVED', user: { isActive: true } } },
    select: { id: true },
  });
  if (!stream) return NextResponse.json({ error: 'LIVE_STREAM_NOT_FOUND' }, { status: 404 });

  const rows = await prisma.chatMessage.findMany({
    where: { streamId, isHidden: false },
    orderBy: { createdAt: 'desc' },
    take: 100,
    select: {
      id: true, body: true, createdAt: true, userId: true,
      user: { select: { fullName: true } },
    },
  });
  return NextResponse.json({
    messages: rows.reverse().map(row => ({
      id: row.id,
      text: row.body,
      sender: row.user.fullName.slice(0, 60),
      isMine: row.userId === user.id,
      createdAt: row.createdAt.toISOString(),
    })),
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });

  const body: unknown = await request.json().catch(() => null);
  const parsed = messageSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_MESSAGE' }, { status: 400 });

  const { streamId } = await context.params;
  const stream = await prisma.liveStream.findFirst({
    where: { id: streamId, status: 'LIVE', seller: { status: 'APPROVED', user: { isActive: true } } },
    select: { id: true },
  });
  if (!stream) return NextResponse.json({ error: 'LIVE_STREAM_NOT_FOUND' }, { status: 404 });

  // Serialize sends from the same user in the same stream so concurrent requests
  // cannot all pass the count check before any of them inserts a message.
  const result = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${streamId}), hashtext(${user.id}))`;

    const activeStream = await tx.liveStream.findFirst({
      where: {
        id: streamId,
        status: 'LIVE',
        seller: { status: 'APPROVED', user: { isActive: true } },
      },
      select: { id: true },
    });
    if (!activeStream) return { ended: true as const };

    const since = new Date(Date.now() - 10_000);
    const recentCount = await tx.chatMessage.count({
      where: { streamId, userId: user.id, createdAt: { gte: since } },
    });
    if (recentCount >= 6) return { limited: true as const };

    const message = await tx.chatMessage.create({
      data: { streamId, userId: user.id, body: parsed.data.body },
      select: { id: true, body: true, createdAt: true },
    });
    return { limited: false as const, message };
  }, { isolationLevel: 'Serializable' }).catch(error => {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2034') {
      return { conflict: true as const };
    }
    throw error;
  });

  if ('ended' in result && result.ended) {
    return NextResponse.json({ error: 'LIVE_STREAM_NOT_FOUND' }, { status: 404 });
  }
  if ('conflict' in result && result.conflict) {
    return NextResponse.json({ error: 'CHAT_SEND_CONFLICT_RETRY' }, { status: 409 });
  }
  if (result.limited) {
    return NextResponse.json({ error: 'CHAT_RATE_LIMITED' }, { status: 429 });
  }

  return NextResponse.json({
    message: {
      id: result.message.id,
      text: result.message.body,
      sender: user.fullName.slice(0, 60),
      isMine: true,
      createdAt: result.message.createdAt.toISOString(),
    },
  }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
}
