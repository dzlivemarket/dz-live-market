import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { productInputSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });

  const seller = await prisma.seller.findUnique({
    where: { userId: user.id },
    select: { id: true, status: true },
  });
  if (!seller) return NextResponse.json({ error: 'SELLER_APPLICATION_REQUIRED' }, { status: 403 });

  const products = await prisma.product.findMany({
    where: { sellerId: seller.id },
    orderBy: { createdAt: 'desc' },
    include: { images: { orderBy: { sortOrder: 'asc' } } },
  });
  return NextResponse.json({ products });
}

export async function POST(request: Request) {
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
  const parsed = productInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'INVALID_INPUT', details: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  const category = await prisma.category.findUnique({
    where: { id: parsed.data.categoryId },
    select: { id: true },
  });
  if (!category) return NextResponse.json({ error: 'CATEGORY_NOT_FOUND' }, { status: 400 });

  const product = await prisma.product.create({
    data: {
      ...parsed.data,
      priceDzd: parsed.data.priceDzd,
      sellerId: seller.id,
      status: 'DRAFT',
    },
    select: {
      id: true, nameFr: true, nameAr: true, priceDzd: true,
      stock: true, status: true, createdAt: true,
    },
  });

  return NextResponse.json({ product }, { status: 201 });
}
