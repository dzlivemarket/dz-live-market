import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { writeAuditEvent } from '@/lib/audit-log';

export const runtime = 'nodejs';

const schema = z.object({
  status: z.enum(['CONFIRMED', 'PROCESSING', 'SHIPPED']),
}).strict();

type RouteContext = { params: Promise<{ orderId: string }> };

const nextStatus: Record<string, string[]> = {
  PENDING: ['CONFIRMED'],
  CONFIRMED: ['PROCESSING'],
  PROCESSING: ['SHIPPED'],
  SHIPPED: [],
  DELIVERED: [],
  CANCELLED: [],
  RETURNED: [],
};

export async function PATCH(request: Request, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (user.role !== 'SELLER') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  const seller = await prisma.seller.findUnique({
    where: { userId: user.id },
    select: { id: true, status: true, customerId: true, orderNumber: true },
  });
  if (!seller || seller.status !== 'APPROVED') {
    return NextResponse.json({ error: 'APPROVED_SELLER_REQUIRED' }, { status: 403 });
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'INVALID_INPUT', details: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  const { orderId } = await context.params;
  try {
    const result = await prisma.$transaction(async tx => {
      const current = await tx.order.findFirst({
        where: { id: orderId, sellerId: seller.id },
        select: { id: true, status: true },
      });
      if (!current) return { error: 'ORDER_NOT_FOUND' as const };
      if (!nextStatus[current.status]?.includes(parsed.data.status)) {
        return { error: 'INVALID_STATUS_TRANSITION' as const, currentStatus: current.status };
      }

      const changed = await tx.order.updateMany({
        where: { id: current.id, sellerId: seller.id, status: current.status },
        data: { status: parsed.data.status },
      });
      if (changed.count !== 1) return { error: 'ORDER_CHANGED_RELOAD' as const };

      const order = await tx.order.findFirst({
        where: { id: current.id, sellerId: seller.id },
        select: { id: true, orderNumber: true, status: true, updatedAt: true },
      });
      if (!order) return { error: 'ORDER_NOT_FOUND' as const };
      await tx.notification.createMany({
        data: [{
          userId: current.customerId,
          type: 'ORDER_STATUS',
          titleFr: 'Mise à jour de votre commande',
          titleAr: 'تحديث حالة طلبك',
          bodyFr: `La commande ${current.orderNumber} : ${order.status}.`,
          bodyAr: `حالة الطلب ${current.orderNumber}: ${order.status}.`,
          href: '/my-orders',
          dedupeKey: `order-status:${order.id}:${order.status}`,
        }],
        skipDuplicates: true,
      });
      await writeAuditEvent(tx, {
        actorId: user.id,
        actorRole: 'SELLER',
        action: 'SELLER_ORDER_STATUS_CHANGED',
        entityType: 'ORDER',
        entityId: orderId,
        metadata: { previousStatus: current.status, newStatus: order.status },
      });
      return { order };
    });

    if ('error' in result) {
      const status = result.error === 'ORDER_NOT_FOUND' ? 404
        : result.error === 'INVALID_STATUS_TRANSITION' || result.error === 'ORDER_CHANGED_RELOAD' ? 409
        : 400;
      return NextResponse.json(result, { status });
    }
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: 'ORDER_UPDATE_FAILED' }, { status: 500 });
  }
}
