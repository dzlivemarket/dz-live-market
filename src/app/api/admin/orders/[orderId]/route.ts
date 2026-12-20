import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';

const schema = z.object({
  status: z.enum(['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED']).optional(),
  paymentStatus: z.enum(['UNPAID', 'PAID', 'REFUNDED']).optional(),
}).strict().refine(value => Object.keys(value).length > 0, { message: 'At least one field is required.' });

type Context = { params: Promise<{ orderId: string }> };

const transitions: Record<string, string[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PROCESSING', 'CANCELLED'],
  PROCESSING: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: ['RETURNED'],
  CANCELLED: [],
  RETURNED: [],
};

export async function PATCH(request: Request, context: Context) {
  const admin = await getCurrentUser();
  if (!admin) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (admin.role !== 'ADMIN') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  const body: unknown = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT', details: parsed.error.flatten().fieldErrors }, { status: 400 });
  const { orderId } = await context.params;

  try {
    const result = await prisma.$transaction(async tx => {
      const current = await tx.order.findUnique({
        where: { id: orderId },
        select: { id: true, status: true, paymentStatus: true, paymentMethod: true, items: { select: { productId: true, quantity: true } } },
      });
      if (!current) return { error: 'ORDER_NOT_FOUND' as const };
      if (parsed.data.status && parsed.data.status !== current.status && !transitions[current.status].includes(parsed.data.status)) {
        return { error: 'INVALID_STATUS_TRANSITION' as const, currentStatus: current.status };
      }
      if (parsed.data.paymentStatus === 'REFUNDED' && current.paymentStatus !== 'PAID') {
        return { error: 'REFUND_REQUIRES_PAID_ORDER' as const };
      }
      if (parsed.data.paymentStatus === 'PAID' && current.status !== 'DELIVERED' && parsed.data.status !== 'DELIVERED') {
        return { error: 'PAYMENT_REQUIRES_DELIVERED_ORDER' as const };
      }
      if (parsed.data.paymentStatus === 'REFUNDED' && current.status !== 'RETURNED' && parsed.data.status !== 'RETURNED') {
        return { error: 'REFUND_REQUIRES_RETURNED_ORDER' as const };
      }
      const changed = await tx.order.updateMany({
        where: { id: orderId, status: current.status, paymentStatus: current.paymentStatus },
        data: parsed.data,
      });
      if (changed.count !== 1) return { error: 'ORDER_CHANGED_RELOAD' as const };
      if (parsed.data.status === 'CANCELLED' && current.status !== 'CANCELLED') {\n        for (const item of current.items) {\n          await tx.product.updateMany({\n            where: { id: item.productId },\n            data: { stock: { increment: item.quantity } },\n          });\n        }\n      }\n      const updated = await tx.order.findUnique({
        where: { id: orderId },
        select: { id: true, orderNumber: true, status: true, paymentMethod: true, paymentStatus: true, subtotalDzd: true, deliveryDzd: true, totalDzd: true, updatedAt: true },
      });
      return updated ? { order: updated } : { error: 'ORDER_NOT_FOUND' as const };
    });
    if ('error' in result) {
      const status = result.error === 'ORDER_NOT_FOUND' ? 404 : result.error === 'INVALID_STATUS_TRANSITION' || result.error === 'ORDER_CHANGED_RELOAD' ? 409 : 400;
      return NextResponse.json(result, { status });
    }
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: 'ORDER_UPDATE_FAILED' }, { status: 500 });
  }
}
