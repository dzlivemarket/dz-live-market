import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { WebhookReceiver } from 'livekit-server-sdk';
import { getLiveKitConfig, createLiveKitRoomService } from '@/lib/livekit';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const config = getLiveKitConfig();
  if (!config) return NextResponse.json({ error: 'LIVE_STREAM_PROVIDER_NOT_CONFIGURED' }, { status: 503 });

  const authorization = request.headers.get('Authorization') || undefined;
  const rawBody = await request.text();
  if (!rawBody || rawBody.length > 1024 * 1024) {
    return NextResponse.json({ error: 'INVALID_WEBHOOK_BODY' }, { status: 400 });
  }

  let event;
  try {
    const receiver = new WebhookReceiver(config.apiKey, config.apiSecret);
    event = await receiver.receive(rawBody, authorization);
  } catch {
    return NextResponse.json({ error: 'INVALID_WEBHOOK_SIGNATURE' }, { status: 401 });
  }

  if (!event.id || !event.event) {
    return NextResponse.json({ error: 'INVALID_WEBHOOK_EVENT' }, { status: 400 });
  }

  try {
    await prisma.liveKitWebhookEvent.create({
      data: { eventId: event.id, event: event.event },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json({ received: true, duplicate: true });
    }
    throw error;
  }

  const roomName = event.room?.name;
  if (!roomName) return NextResponse.json({ received: true, ignored: true });

  const stream = await prisma.liveStream.findFirst({
    where: { providerRoomId: roomName },
    select: { id: true, status: true },
  });
  if (!stream) return NextResponse.json({ received: true, ignored: true });

  if (event.event === 'room_finished') {
    await prisma.liveStream.updateMany({
      where: { id: stream.id, status: 'LIVE' },
      data: { status: 'ENDED', endedAt: new Date(), viewerCount: 0 },
    });
    return NextResponse.json({ received: true });
  }

  if (event.event === 'participant_joined' || event.event === 'participant_left') {
    try {
      const participants = await createLiveKitRoomService(config).listParticipants(roomName);
      const viewerCount = participants.filter(participant => participant.name !== 'Host').length;
      await prisma.liveStream.updateMany({
        where: { id: stream.id, status: 'LIVE' },
        data: { viewerCount },
      });
    } catch {
      // LiveKit retries webhook delivery; keep the event accepted and allow the next event to refresh presence.
      return NextResponse.json({ received: true, presencePending: true });
    }
  }

  return NextResponse.json({ received: true });
}
