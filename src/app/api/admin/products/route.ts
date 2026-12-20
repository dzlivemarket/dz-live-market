import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const admin = await getCurrentUser();
  if (!admin) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (admin.role !== 'ADMIN') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  const url = new URL(request.url);
  const q = (url.searchParams.get('q') || '').trim().slice(0, 100);
  const status = url.searchParams.get('status');
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
  const pageSize = 25;
  const where = {
    ...(q ? { OR: [{ nameFr: { contains: q, mode: 'insensitive' as const } }, { nameAr: { contains: q, mode: 'insensitive' as const } }, { seller: { shopNameFr: { contains: q, mode: 'insensitive' as const } } }] } : {}),
    ...(status && ['DRAFT', 'ACTIVE', 'HIDDEN', 'ARCHIVED'].includes(status) ? { status: status as 'DRAFT' | 'ACTIVE' | 'HIDDEN' | 'ARCHIVED' } : {}),
  };
  const [total, products] = await prisma.$transaction([
    prisma.product.count({ where }),
    prisma.product.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize,
      select: { id: true, nameFr: true, nameAr: true, priceDzd: true, stock: true, status: true, createdAt: true,
        seller: { select: { shopNameFr: true, status: true } }, category: { select: { nameFr: true, nameAr: true } },
        images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true } } },
    }),
  ]);
  return NextResponse.json({ products, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } }, { headers: { 'Cache-Control': 'private, no-store' } });
}
