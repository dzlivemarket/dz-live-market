import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { writeAuditEvent } from '@/lib/audit-log';

export const runtime = 'nodejs';

const updateSchema = z.object({ isActive: z.boolean() }).strict();
type RouteContext = { params: Promise<{ userId: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const admin = await getCurrentUser();
  if (!admin) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (admin.role !== 'ADMIN') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  const body: unknown = await request.json().catch(() => null);
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });

  const { userId } = await context.params;
  if (userId === admin.id && !parsed.data.isActive) {
    return NextResponse.json({ error: 'CANNOT_DEACTIVATE_SELF' }, { status: 400 });
  }

  const existing = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, isActive: true } });
  if (!existing) return NextResponse.json({ error: 'USER_NOT_FOUND' }, { status: 404 });

  const user = await prisma.$transaction(async tx => {
    const updated = await tx.user.update({
      where: { id: userId }, data: { isActive: parsed.data.isActive },
      select: { id: true, fullName: true, email: true, role: true, isActive: true },
    });
    if (!parsed.data.isActive) {
      await tx.userSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });

      const seller = await tx.seller.findUnique({ where: { userId }, select: { id: true } });
      if (seller) {
        const activeStreams = await tx.liveStream.findMany({
          where: { sellerId: seller.id, status: 'LIVE' },
          select: { providerRoomId: true },
        });
        await tx.liveStream.updateMany({
          where: { sellerId: seller.id, status: 'LIVE' },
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
    }
    await writeAuditEvent(tx, { actorId: admin.id, actorRole: 'ADMIN', action: parsed.data.isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED', entityType: 'USER', entityId: userId, metadata: { previousActive: existing.isActive, newActive: parsed.data.isActive } });
    return updated;
  });
  return NextResponse.json({ user });
}
