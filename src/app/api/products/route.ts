import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = (url.searchParams.get('q') || '').trim().slice(0, 100);
  const categoryId = url.searchParams.get('categoryId') || undefined;
  const productId = (url.searchParams.get('productId') || '').trim().slice(0, 128);
  const page = Math.max(1, Math.min(10000, Number(url.searchParams.get('page')) || 1));
  const pageSize = 24;
  const where = {
    status: 'ACTIVE' as const,
    stock: { gt: 0 },
    seller: { status: 'APPROVED' as const, user: { isActive: true, role: 'SELLER' as const } },
    ...(categoryId ? { categoryId } : {}),
    ...(productId ? { id: productId } : {}),
    ...(q ? { OR: [
      { nameFr: { contains: q, mode: 'insensitive' as const } },
      { nameAr: { contains: q, mode: 'insensitive' as const } },
      { descriptionFr: { contains: q, mode: 'insensitive' as const } },
      { descriptionAr: { contains: q, mode: 'insensitive' as const } },
    ] } : {}),
  };
  const [total, products] = await prisma.$transaction([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize,
      select: {
        id: true, nameFr: true, nameAr: true, descriptionFr: true, descriptionAr: true,
        priceDzd: true, stock: true,
        images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true, altFr: true, altAr: true } },
        seller: { select: { id: true, shopNameFr: true, shopNameAr: true } },
        category: { select: { nameFr: true, nameAr: true } },
      },
    }),
  ]);
  return NextResponse.json({
    products: products.map(product => ({ ...product, priceDzd: product.priceDzd.toString() })),
    pagination: { page, pageSize, total, pages: Math.max(1, Math.ceil(total / pageSize)) },
  }, { headers: { 'Cache-Control': 'public, max-age=30, stale-while-revalidate=60' } });
}
