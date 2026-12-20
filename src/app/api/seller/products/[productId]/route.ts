import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { productInputSchema } from '@/lib/validation';

export const runtime = 'nodejs';

const updateSchema = productInputSchema.partial().strict().refine(
  (value) => Object.keys(value).length > 0,
  { message: 'At least one field is required.' },
);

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

  const { productId } = await context.params;
  const body: unknown = await request.json().catch(() => null);
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'INVALID_INPUT', details: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  if (parsed.data.categoryId) {
    const category = await prisma.category.findUnique({
      where: { id: parsed.data.categoryId },
      select: { id: true },
    });
    if (!category) return NextResponse.json({ error: 'CATEGORY_NOT_FOUND' }, { status: 400 });
  }

  const result = await prisma.product.updateMany({
    where: { id: productId, sellerId: seller.id },
    data: parsed.data,
  });
  if (result.count === 0) {
    return NextResponse.json({ error: 'PRODUCT_NOT_FOUND' }, { status: 404 });
  }

  const product = await prisma.product.findFirst({
    where: { id: productId, sellerId: seller.id },
    select: {
      id: true, nameFr: true, nameAr: true, priceDzd: true,
      stock: true, status: true, updatedAt: true,
    },
  });
  return NextResponse.json({ product });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });

  const seller = await prisma.seller.findUnique({
    where: { userId: user.id },
    select: { id: true, status: true },
  });
  if (!seller || seller.status !== 'APPROVED') {
    return NextResponse.json({ error: 'APPROVED_SELLER_REQUIRED' }, { status: 403 });
  }

  const { productId } = await context.params;
  const result = await prisma.product.deleteMany({
    where: { id: productId, sellerId: seller.id, status: 'DRAFT' },
  });
  if (result.count === 0) {
    return NextResponse.json(
      { error: 'DRAFT_PRODUCT_NOT_FOUND_OR_NOT_OWNED' },
      { status: 404 },
    );
  }
  return NextResponse.json({ success: true });
}
