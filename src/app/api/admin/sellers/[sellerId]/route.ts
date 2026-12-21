import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { writeAuditEvent } from '@/lib/audit-log';

export const runtime = 'nodejs';

const decisionSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED', 'SUSPENDED']),
}).strict();

type RouteContext = { params: Promise<{ sellerId: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (user.role !== 'ADMIN') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  const body: unknown = await request.json().catch(() => null);
  const parsed = decisionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'INVALID_INPUT', details: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  const { sellerId } = await context.params;
  const existing = await prisma.seller.findUnique({
    where: { id: sellerId },
    select: { id: true, userId: true, status: true },
  });
  if (!existing) return NextResponse.json({ error: 'SELLER_NOT_FOUND' }, { status: 404 });

  const updated = await prisma.$transaction(async (tx) => {
    if (parsed.data.status !== 'APPROVED') {
      const activeStreams = await tx.liveStream.findMany({
        where: { sellerId, status: 'LIVE' },
        select: { id: true, providerRoomId: true },
      });
      await tx.liveStream.updateMany({
        where: { sellerId, status: 'LIVE' },
        data: { status: 'ENDED', endedAt: new Date(), viewerCount: 0 },
      });
      for (const stream of activeStreams) {
        if (!stream.providerRoomId) continue;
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
    }

    const seller = await tx.seller.update({
      where: { id: sellerId },
      data: { status: parsed.data.status },
      select: { id: true, shopNameFr: true, shopNameAr: true, status: true, updatedAt: true },
    });

    if (parsed.data.status === 'APPROVED') {
      await tx.user.update({
        where: { id: existing.userId },
        data: { role: 'SELLER' },
      });
    } else {
      await tx.user.updateMany({
        where: { id: existing.userId, role: 'SELLER' },
        data: { role: 'CUSTOMER' },
      });
    }

    await writeAuditEvent(tx, {
      actorId: user.id, actorRole: 'ADMIN', action: 'SELLER_STATUS_CHANGED',
      entityType: 'SELLER', entityId: sellerId,
      metadata: { previousStatus: existing.status, newStatus: parsed.data.status },
    });
    return seller;
  });

  return NextResponse.json({ application: updated });
}
