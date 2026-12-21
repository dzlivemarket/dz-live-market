import { randomUUID, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createLiveKitRoomService, getLiveKitConfig } from '@/lib/livekit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  const supplied = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!secret || !supplied) return false;
  const expectedBuffer = Buffer.from(secret);
  const suppliedBuffer = Buffer.from(supplied);
  return expectedBuffer.length === suppliedBuffer.length && timingSafeEqual(expectedBuffer, suppliedBuffer);
}

export async function POST(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }

  const now = new Date();
  const retentionCutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  // Database-only maintenance must continue even when the optional live provider is offline.
  const [webhookEventsDeleted, expiredSessionsDeleted] = await Promise.all([
    prisma.liveKitWebhookEvent.deleteMany({
      where: { processedAt: { lt: retentionCutoff } },
    }),
    prisma.userSession.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: now } },
          { revokedAt: { lt: retentionCutoff } },
        ],
      },
    }),
  ]);

  const config = getLiveKitConfig();
  if (!config) {
    return NextResponse.json({
      error: 'LIVE_STREAM_PROVIDER_NOT_CONFIGURED',
      webhookEventsDeleted: webhookEventsDeleted.count,
      expiredSessionsDeleted: expiredSessionsDeleted.count,
    }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }

  const staleLease = new Date(now.getTime() - 10 * 60 * 1000);
  const candidates = await prisma.liveKitRoomCleanup.findMany({
    where: {
      completedAt: null,
      nextAttemptAt: { lte: now },
      OR: [{ processingStartedAt: null }, { processingStartedAt: { lt: staleLease } }],
    },
    orderBy: { nextAttemptAt: 'asc' },
    take: 25,
    select: { id: true, roomName: true, attempts: true },
  });

  const roomService = createLiveKitRoomService(config);
  let completed = 0;
  let deferred = 0;

  for (const item of candidates) {
    const token = randomUUID();
    const claim = await prisma.liveKitRoomCleanup.updateMany({
      where: {
        id: item.id,
        completedAt: null,
        nextAttemptAt: { lte: now },
        OR: [{ processingStartedAt: null }, { processingStartedAt: { lt: staleLease } }],
      },
      data: { processingStartedAt: now, processingToken: token, attempts: { increment: 1 } },
    });
    if (claim.count !== 1) continue;

    try {
      await roomService.deleteRoom(item.roomName);
      const result = await prisma.liveKitRoomCleanup.updateMany({
        where: { id: item.id, processingToken: token, completedAt: null },
        data: { completedAt: new Date(), processingStartedAt: null, processingToken: null, lastError: null },
      });
      if (result.count === 1) completed++;
    } catch {
      const attempt = item.attempts + 1;
      const delayMs = Math.min(6 * 60 * 60 * 1000, 60_000 * (2 ** Math.min(attempt - 1, 8)));
      await prisma.liveKitRoomCleanup.updateMany({
        where: { id: item.id, processingToken: token, completedAt: null },
        data: {
          processingStartedAt: null,
          processingToken: null,
          nextAttemptAt: new Date(Date.now() + delayMs),
          lastError: 'LIVEKIT_ROOM_DELETE_FAILED',
        },
      });
      deferred++;
    }
  }

  return NextResponse.json({
    success: true,
    scanned: candidates.length,
    completed,
    deferred,
    webhookEventsDeleted: webhookEventsDeleted.count,
    expiredSessionsDeleted: expiredSessionsDeleted.count,
  }, { headers: { 'Cache-Control': 'no-store' } });
}
