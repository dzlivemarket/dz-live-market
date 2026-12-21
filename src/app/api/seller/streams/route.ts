import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { Prisma } from '@/generated/prisma/client';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createLiveKitRoomService, getLiveKitConfig } from '@/lib/livekit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createSchema = z.object({
  titleFr: z.string().trim().min(3).max(120),
  titleAr: z.string().trim().min(3).max(120).optional(),
}).strict();

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (user.role !== 'SELLER') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  const seller = await prisma.seller.findUnique({
    where: { userId: user.id },
    select: { id: true, status: true, shopNameFr: true, shopNameAr: true },
  });
  if (!seller || seller.status !== 'APPROVED') {
    return NextResponse.json({ error: 'APPROVED_SELLER_REQUIRED' }, { status: 403 });
  }

  const streams = await prisma.liveStream.findMany({
    where: { sellerId: seller.id },
    orderBy: { createdAt: 'desc' },
    take: 30,
    select: {
      id: true, titleFr: true, titleAr: true, status: true,
      startedAt: true, endedAt: true, viewerCount: true, createdAt: true,
    },
  });
  return NextResponse.json({ streams }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (user.role !== 'SELLER') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  const config = getLiveKitConfig();
  if (!config) {
    return NextResponse.json({ error: 'LIVE_STREAM_PROVIDER_NOT_CONFIGURED' }, { status: 503 });
  }

  const seller = await prisma.seller.findUnique({
    where: { userId: user.id },
    select: { id: true, status: true },
  });
  if (!seller || seller.status !== 'APPROVED') {
    return NextResponse.json({ error: 'APPROVED_SELLER_REQUIRED' }, { status: 403 });
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'INVALID_INPUT', details: parsed.error.flatten().fieldErrors }, { status: 400 });
  }

  const roomName = 'dzlm_' + randomUUID().replace(/-/g, '');
  let stream;
  try {
    stream = await prisma.$transaction(async tx => {
      const eligibleSeller = await tx.seller.findFirst({
        where: { id: seller.id, status: 'APPROVED', user: { isActive: true, role: 'SELLER' } },
        select: { id: true },
      });
      if (!eligibleSeller) throw new Error('APPROVED_SELLER_REQUIRED');

      const active = await tx.liveStream.count({
        where: { sellerId: seller.id, status: 'LIVE' },
      });
      if (active > 0) throw new Error('SELLER_ALREADY_LIVE');
      return tx.liveStream.create({
        data: {
          sellerId: seller.id,
          titleFr: parsed.data.titleFr,
          titleAr: parsed.data.titleAr,
          status: 'SCHEDULED',
          providerRoomId: roomName,
        },
        select: { id: true, titleFr: true, titleAr: true, status: true },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Error && error.message === 'SELLER_ALREADY_LIVE') {
      return NextResponse.json({ error: 'SELLER_ALREADY_LIVE' }, { status: 409 });
    }
    if (error instanceof Error && error.message === 'APPROVED_SELLER_REQUIRED') {
      return NextResponse.json({ error: 'APPROVED_SELLER_REQUIRED' }, { status: 403 });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
      return NextResponse.json({ error: 'STREAM_START_CONFLICT_RETRY' }, { status: 409 });
    }
    throw error;
  }

  const roomService = createLiveKitRoomService(config);
  try {
    await roomService.createRoom({
      name: roomName,
      emptyTimeout: 10 * 60,
      maxParticipants: 1000,
    });
    const updated = await prisma.$transaction(async tx => {
      const startedAt = new Date();
      const activated = await tx.liveStream.updateMany({
        where: {
          id: stream.id,
          status: 'SCHEDULED',
          seller: { status: 'APPROVED', user: { isActive: true, role: 'SELLER' } },
        },
        data: { status: 'LIVE', startedAt },
      });
      if (activated.count !== 1) throw new Error('STREAM_START_NO_LONGER_AUTHORIZED');

      const followers = await tx.follow.findMany({
        where: { sellerId: seller.id, userId: { not: user.id }, user: { isActive: true } },
        select: { userId: true },
      });
      if (followers.length) {
        await tx.notification.createMany({
          data: followers.map(follower => ({
            userId: follower.userId,
            type: 'FOLLOWED_SELLER_LIVE',
            titleFr: 'Un vendeur que vous suivez est en direct',
            titleAr: 'متجر تتابعه بدأ بثاً مباشراً',
            bodyFr: `${seller.shopNameFr} est maintenant en direct : ${parsed.data.titleFr}`,
            bodyAr: `${seller.shopNameAr || seller.shopNameFr} يبث الآن: ${parsed.data.titleAr || parsed.data.titleFr}`,
            href: `/live/${stream.id}`,
            dedupeKey: `live-stream:${stream.id}`,
          })),
          skipDuplicates: true,
        });
      }

      return tx.liveStream.findUniqueOrThrow({
        where: { id: stream.id },
        select: { id: true, titleFr: true, titleAr: true, status: true, startedAt: true },
      });
    });
    return NextResponse.json({ stream: updated }, { status: 201 });
  } catch {
    await prisma.liveStream.updateMany({
      where: { id: stream.id, status: 'SCHEDULED' },
      data: { status: 'CANCELLED', endedAt: new Date() },
    });
    try {
      await roomService.deleteRoom(roomName);
    } catch {
      await prisma.liveKitRoomCleanup.upsert({
        where: { roomName },
        create: { roomName, attempts: 1, nextAttemptAt: new Date(Date.now() + 60_000), lastError: 'LIVEKIT_ROOM_DELETE_FAILED' },
        update: { attempts: { increment: 1 }, nextAttemptAt: new Date(Date.now() + 60_000), completedAt: null, lastError: 'LIVEKIT_ROOM_DELETE_FAILED' },
      });
    }
    return NextResponse.json({ error: 'LIVE_STREAM_START_FAILED' }, { status: 502 });
  }
}
