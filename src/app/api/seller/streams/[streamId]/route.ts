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

  const changed = await prisma.liveStream.updateMany({
    where: { id: stream.id, sellerId: seller.id, status: 'LIVE' },
    data: { status: 'ENDED', endedAt: new Date() },
  });
  if (changed.count !== 1) {
    return NextResponse.json({ error: 'STREAM_STATE_CHANGED_RELOAD' }, { status: 409 });
  }

  const config = getLiveKitConfig();
  if (config && stream.providerRoomId) {
    try {
      await createLiveKitRoomService(config).deleteRoom(stream.providerRoomId);
    } catch {
      // The stream is already ended in the application; provider cleanup can be retried operationally.
    }
  }

  return NextResponse.json({ success: true, status: 'ENDED' });
}
