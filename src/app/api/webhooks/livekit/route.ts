import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { Prisma } from '@/generated/prisma/client';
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
    event = await new WebhookReceiver(config.apiKey, config.apiSecret).receive(rawBody, authorization);
  } catch {
    return NextResponse.json({ error: 'INVALID_WEBHOOK_SIGNATURE' }, { status: 401 });
  }

  if (!event.id || !event.event) {
    return NextResponse.json({ error: 'INVALID_WEBHOOK_EVENT' }, { status: 400 });
  }

  try {
    await prisma.liveKitWebhookEvent.create({ data: { eventId: event.id, event: event.event } });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
  }

  // Atomically claim an unprocessed event. A stale lease allows recovery after a
  // crashed worker or a transient provider/API failure without concurrent handling.
  const now = new Date();
  const processingToken = randomUUID();
  const leaseExpiredBefore = new Date(now.getTime() - 5 * 60 * 1000);
  const claim = await prisma.liveKitWebhookEvent.updateMany({
    where: {
      eventId: event.id,
      processedAt: null,
      OR: [
        { processingStartedAt: null },
        { processingStartedAt: { lt: leaseExpiredBefore } },
      ],
    },
    data: { processingStartedAt: now, processingToken },
  });
  if (claim.count === 0) {
    const receipt = await prisma.liveKitWebhookEvent.findUnique({
      where: { eventId: event.id },
      select: { processedAt: true },
    });
    if (receipt?.processedAt) {
      return NextResponse.json({ received: true, duplicate: true }, {
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    // A 5xx response asks LiveKit to retry. Returning 2xx here could permanently
    // lose an event if the worker holding the lease crashed before processing it.
    return NextResponse.json({ error: 'WEBHOOK_PROCESSING_RETRY' }, {
      status: 503,
      headers: { 'Retry-After': '30', 'Cache-Control': 'no-store' },
    });
  }

  const markProcessed = async () => {
    const result = await prisma.liveKitWebhookEvent.updateMany({
      where: { eventId: event.id, processedAt: null, processingToken },
      data: { processedAt: new Date(), processingStartedAt: null, processingToken: null },
    });
    return result.count === 1;
  };

  const roomName = event.room?.name;
  if (!roomName) {
    const marked = await markProcessed();
    if (!marked) {
      return NextResponse.json({ error: 'WEBHOOK_PROCESSING_RETRY' }, {
        status: 503,
        headers: { 'Retry-After': '30', 'Cache-Control': 'no-store' },
      });
    }
    return NextResponse.json({ received: true, ignored: true });
  }

  const stream = await prisma.liveStream.findFirst({
    where: { providerRoomId: roomName },
    select: { id: true },
  });
  if (!stream) {
    const marked = await markProcessed();
    if (!marked) {
      return NextResponse.json({ error: 'WEBHOOK_PROCESSING_RETRY' }, {
        status: 503,
        headers: { 'Retry-After': '30', 'Cache-Control': 'no-store' },
      });
    }
    return NextResponse.json({ received: true, ignored: true });
  }

  if (event.event === 'room_finished') {
    await prisma.$transaction(async (tx) => {
      // Serialize room-finished and presence updates for this stream.
      await tx.$queryRaw`SELECT "id" FROM "LiveStream" WHERE "id" = ${stream.id} FOR UPDATE`;
      await tx.liveStream.updateMany({
        where: { id: stream.id, status: 'LIVE' },
        data: { status: 'ENDED', endedAt: new Date(), viewerCount: 0 },
      });
    }, {
      maxWait: 5000,
      timeout: 20000,
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
    });
  } else if (event.event === 'participant_joined' || event.event === 'participant_left') {
    try {
      await prisma.$transaction(async (tx) => {
        // Hold the stream row lock while reading LiveKit's authoritative presence
        // snapshot. Concurrent webhook deliveries therefore cannot overwrite a
        // newer snapshot with an older one.
        await tx.$queryRaw`SELECT "id" FROM "LiveStream" WHERE "id" = ${stream.id} FOR UPDATE`;
        const currentStream = await tx.liveStream.findUnique({
          where: { id: stream.id },
          select: { status: true },
        });
        if (!currentStream || currentStream.status !== 'LIVE') return;

        const participants = await createLiveKitRoomService(config).listParticipants(roomName);
        const viewerCount = participants.filter(participant => participant.name !== 'Host').length;
        await tx.liveStream.update({
          where: { id: stream.id },
          data: { viewerCount },
        });
      }, {
        maxWait: 5000,
        timeout: 20000,
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      });
    } catch {
      // Release only our own lease so the provider's next delivery can retry promptly.
      await prisma.liveKitWebhookEvent.updateMany({
        where: { eventId: event.id, processedAt: null, processingToken },
        data: { processingStartedAt: null, processingToken: null },
      });
      return NextResponse.json({ error: 'PRESENCE_SYNC_RETRY' }, {
        status: 503,
        headers: { 'Retry-After': '10', 'Cache-Control': 'no-store' },
      });
    }
  }

  const marked = await markProcessed();
  if (!marked) {
    return NextResponse.json({ error: 'WEBHOOK_PROCESSING_RETRY' }, {
      status: 503,
      headers: { 'Retry-After': '30', 'Cache-Control': 'no-store' },
    });
  }
  return NextResponse.json({ received: true });
}
