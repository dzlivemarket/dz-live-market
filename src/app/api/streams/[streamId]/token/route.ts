import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createLiveKitParticipantToken, getLiveKitConfig } from '@/lib/livekit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ streamId: string }> };

export async function POST(_request: Request, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });

  const config = getLiveKitConfig();
  if (!config) {
    return NextResponse.json({ error: 'LIVE_STREAM_PROVIDER_NOT_CONFIGURED' }, { status: 503 });
  }

  const { streamId } = await context.params;
  const stream = await prisma.liveStream.findFirst({
    where: {
      id: streamId,
      status: 'LIVE',
      seller: { status: 'APPROVED', user: { isActive: true } },
    },
    select: { id: true, providerRoomId: true, sellerId: true },
  });
  if (!stream || !stream.providerRoomId) {
    return NextResponse.json({ error: 'LIVE_STREAM_NOT_FOUND' }, { status: 404 });
  }

  let canPublish = false;
  if (user.role === 'SELLER') {
    const seller = await prisma.seller.findUnique({
      where: { userId: user.id },
      select: { id: true, status: true },
    });
    if (seller?.id === stream.sellerId && seller.status === 'APPROVED') {
      canPublish = true;
    }
  }

  const token = await createLiveKitParticipantToken({
    config,
    roomName: stream.providerRoomId,
    identity: 'participant_' + randomUUID().replace(/-/g, ''),
    canPublish,
    participantName: canPublish ? 'Host' : 'Viewer',
  });

  return NextResponse.json({
    token,
    serverUrl: config.url,
    role: canPublish ? 'host' : 'viewer',
  }, {
    headers: {
      'Cache-Control': 'private, no-store',
      'Pragma': 'no-cache',
    },
  });
}
