import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { writeAuditEvent } from '@/lib/audit-log';

export const runtime = 'nodejs';
const schema = z.object({ status: z.enum(['ACTIVE', 'HIDDEN', 'ARCHIVED']) }).strict();
type Context = { params: Promise<{ productId: string }> };

export async function PATCH(request: Request, context: Context) {
  const admin = await getCurrentUser();
  if (!admin) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (admin.role !== 'ADMIN') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  const body: unknown = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  const { productId } = await context.params;
  const product = await prisma.product.findUnique({ where: { id: productId }, select: { id: true, stock: true, status: true, images: { select: { id: true }, take: 1 } } });
  if (!product) return NextResponse.json({ error: 'PRODUCT_NOT_FOUND' }, { status: 404 });
  if (parsed.data.status === 'ACTIVE' && (product.stock <= 0 || product.images.length === 0)) {
    return NextResponse.json({ error: 'PRODUCT_NOT_READY' }, { status: 400 });
  }
  const existingStatus = product.status;
  const updated = await prisma.$transaction(async tx => {
    const product = await tx.product.update({ where: { id: productId }, data: { status: parsed.data.status }, select: { id: true, status: true } });
    await writeAuditEvent(tx, { actorId: admin.id, actorRole: 'ADMIN', action: 'PRODUCT_STATUS_CHANGED', entityType: 'PRODUCT', entityId: productId, metadata: { previousStatus: existingStatus, newStatus: parsed.data.status } });
    return product;
  });
  return NextResponse.json({ product: updated });
}
