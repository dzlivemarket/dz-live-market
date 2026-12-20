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

  const since = new Date(Date.now() - 10_000);
  const recentCount = await prisma.chatMessage.count({
    where: { streamId, userId: user.id, createdAt: { gte: since } },
  });
  if (recentCount >= 6) return NextResponse.json({ error: 'CHAT_RATE_LIMITED' }, { status: 429 });

  const message = await prisma.chatMessage.create({
    data: { streamId, userId: user.id, body: parsed.data.body },
    select: { id: true, body: true, createdAt: true },
  });
  return NextResponse.json({
    message: {
      id: message.id,
      text: message.body,
      sender: user.fullName.slice(0, 60),
      isMine: true,
      createdAt: message.createdAt.toISOString(),
    },
  }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
}
