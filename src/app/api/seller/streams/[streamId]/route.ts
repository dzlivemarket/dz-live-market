import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createLiveKitRoomService, getLiveKitConfig } from '@/lib/livekit';

export const runtime = 'nodejs';

type RouteContext = { params: Promise<{ streamId: string }> };

export async function PATCH(_request: Request, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (user.role !== 'SELLER') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  const seller = await prisma.seller.findUnique({
    where: { userId: user.id },
    select: { id: true, status: true },
  });
  if (!seller || seller.status !== 'APPROVED') {
    return NextResponse.json({ error: 'APPROVED_SELLER_REQUIRED' }, { status: 403 });
  }

  const { streamId } = await context.params;
  const stream = await prisma.liveStream.findFirst({
    where: { id: streamId, sellerId: seller.id, status: 'LIVE' },
    select: { id: true, providerRoomId: true },
  });
  if (!stream) return NextResponse.json({ error: 'LIVE_STREAM_NOT_FOUND' }, { status: 404 });

  const ended = await prisma.$transaction(async tx => {
    const changed = await tx.liveStream.updateMany({
      where: { id: stream.id, sellerId: seller.id, status: 'LIVE' },
      data: { status: 'ENDED', endedAt: new Date(), viewerCount: 0 },
    });
    if (changed.count !== 1) return false;

    if (stream.providerRoomId) {
      await tx.liveKitRoomCleanup.upsert({
        where: { roomName: stream.providerRoomId },
        create: { roomName: stream.providerRoomId },
        update: {
          attempts: 0,
          nextAttemptAt: new Date(),
          processingStartedAt: null,
          processingToken: null,
          completedAt: null,
          lastError: null,
        },
      });
    }
    return true;
  });

  if (!ended) {
    return NextResponse.json({ error: 'STREAM_STATE_CHANGED_RELOAD' }, { status: 409 });
  }

  let cleanupQueued = Boolean(stream.providerRoomId);
  const config = getLiveKitConfig();
  if (config && stream.providerRoomId) {
    try {
      await createLiveKitRoomService(config).deleteRoom(stream.providerRoomId);
      await prisma.liveKitRoomCleanup.updateMany({
        where: { roomName: stream.providerRoomId, completedAt: null },
        data: { completedAt: new Date(), processingStartedAt: null, processingToken: null, lastError: null },
      });
      cleanupQueued = false;
    } catch {
      await prisma.liveKitRoomCleanup.updateMany({
        where: { roomName: stream.providerRoomId, completedAt: null },
        data: {
          attempts: { increment: 1 },
          nextAttemptAt: new Date(Date.now() + 60_000),
          lastError: 'LIVEKIT_ROOM_DELETE_FAILED',
        },
      });
    }
  }

  return NextResponse.json({ success: true, status: 'ENDED', cleanupQueued });
}
