import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';

const statusSchema = z.object({ status: z.enum(['ACTIVE', 'HIDDEN']) }).strict();
type RouteContext = { params: Promise<{ productId: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });

  const seller = await prisma.seller.findUnique({
    where: { userId: user.id },
    select: { id: true, status: true },
  });
  if (!seller || seller.status !== 'APPROVED') {
    return NextResponse.json({ error: 'APPROVED_SELLER_REQUIRED' }, { status: 403 });
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = statusSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'INVALID_INPUT', details: parsed.error.flatten().fieldErrors }, { status: 400 });
  }

  const { productId } = await context.params;
  const product = await prisma.product.findFirst({
    where: { id: productId, sellerId: seller.id },
    select: { id: true, stock: true, _count: { select: { images: true } } },
  });
  if (!product) return NextResponse.json({ error: 'PRODUCT_NOT_FOUND' }, { status: 404 });
  if (parsed.data.status === 'ACTIVE' && (product.stock < 1 || product._count.images < 1)) {
    return NextResponse.json(
      { error: 'PRODUCT_NOT_READY', requirements: ['AT_LEAST_ONE_IMAGE', 'POSITIVE_STOCK'] },
      { status: 409 },
    );
  }

  const updated = await prisma.product.update({
    where: { id: productId },
    data: { status: parsed.data.status },
    select: { id: true, status: true, updatedAt: true },
  });
  return NextResponse.json({ product: updated });
}
