import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { DataPacket_Kind } from 'livekit-server-sdk';
import { createLiveKitRoomService, getLiveKitConfig } from '@/lib/livekit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ streamId: string }> };
const messageSchema = z.object({ body: z.string().trim().min(1).max(500) }).strict();

export async function GET(request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const { streamId } = await context.params;
  const stream = await prisma.liveStream.findFirst({
    where: { id: streamId, status: 'LIVE', seller: { status: 'APPROVED', user: { isActive: true } } },
    select: { id: true },
  });
  if (!stream) return NextResponse.json({ error: 'LIVE_STREAM_NOT_FOUND' }, { status: 404 });

  const url = new URL(request.url);
  const afterId = url.searchParams.get('afterId');
  const afterCreatedAtRaw = url.searchParams.get('afterCreatedAt');
  const afterCreatedAt = afterCreatedAtRaw ? new Date(afterCreatedAtRaw) : null;
  if ((afterId && !afterCreatedAt) || (afterCreatedAt && (!afterId || Number.isNaN(afterCreatedAt.getTime())))) {
    return NextResponse.json({ error: 'INVALID_CHAT_CURSOR' }, { status: 400 });
  }

  const rows = await prisma.chatMessage.findMany({
    where: {
      streamId,
      isHidden: false,
      ...(afterId && afterCreatedAt ? {
        OR: [
          { createdAt: { gt: afterCreatedAt } },
          { createdAt: afterCreatedAt, id: { gt: afterId } },
        ],
      } : {}),
    },
    orderBy: afterId ? [{ createdAt: 'asc' }, { id: 'asc' }] : [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 100,
    select: {
      id: true, body: true, createdAt: true, userId: true,
      user: { select: { fullName: true } },
    },
  });
  const orderedRows = afterId ? rows : rows.reverse();
  return NextResponse.json({
    messages: orderedRows.map(row => ({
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
    select: { id: true, providerRoomId: true },
  });
  if (!stream) return NextResponse.json({ error: 'LIVE_STREAM_NOT_FOUND' }, { status: 404 });

  // Serialize sends from the same user in the same stream so concurrent requests
  // cannot all pass the count check before any of them inserts a message.
  type ChatSendResult =
    | { kind: 'ended' }
    | { kind: 'limited' }
    | { kind: 'created'; message: { id: string; body: string; createdAt: Date } }
    | { kind: 'conflict' };

  const result: ChatSendResult = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${streamId}), hashtext(${user.id}))::text AS locked`;

    const activeStream = await tx.liveStream.findFirst({
      where: {
        id: streamId,
        status: 'LIVE',
        seller: { status: 'APPROVED', user: { isActive: true } },
      },
      select: { id: true },
    });
    if (!activeStream) return { kind: 'ended' as const };

    const since = new Date(Date.now() - 10_000);
    const recentCount = await tx.chatMessage.count({
      where: { streamId, userId: user.id, createdAt: { gte: since } },
    });
    if (recentCount >= 6) return { kind: 'limited' as const };

    const message = await tx.chatMessage.create({
      data: { streamId, userId: user.id, body: parsed.data.body },
      select: { id: true, body: true, createdAt: true },
    });
    return { kind: 'created' as const, message };
  }, { isolationLevel: 'Serializable' }).catch(error => {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2034') {
      return { kind: 'conflict' as const };
    }
    throw error;
  });

  if (result.kind === 'ended') {
    return NextResponse.json({ error: 'LIVE_STREAM_NOT_FOUND' }, { status: 404 });
  }
  if (result.kind === 'conflict') {
    return NextResponse.json({ error: 'CHAT_SEND_CONFLICT_RETRY' }, { status: 409 });
  }
  if (result.kind === 'limited') {
    return NextResponse.json({ error: 'CHAT_RATE_LIMITED' }, { status: 429 });
  }

  if (result.kind !== 'created') {
    return NextResponse.json({ error: 'CHAT_SEND_FAILED' }, { status: 500 });
  }

  const responseMessage = {
    id: result.message.id,
    text: result.message.body,
    sender: user.fullName.slice(0, 60),
    isMine: true,
    createdAt: result.message.createdAt.toISOString(),
  };

  // The database is the source of truth. LiveKit server-side broadcast makes
  // messages from viewers realtime without granting viewers canPublishData.
  // If LiveKit is temporarily unavailable, the persisted message remains
  // available through the history endpoint as a fallback.
  const liveKitConfig = getLiveKitConfig();
  if (liveKitConfig && stream.providerRoomId) {
    try {
      const packet = new TextEncoder().encode(JSON.stringify({
        type: 'chat',
        ...responseMessage,
      }));
      await createLiveKitRoomService(liveKitConfig).sendData(
        stream.providerRoomId,
        packet,
        DataPacket_Kind.RELIABLE,
        { topic: 'chat' },
      );
    } catch {
      // Do not fail a message that has already been committed to PostgreSQL.
    }
  }

  return NextResponse.json({
    message: responseMessage,
  }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
}
