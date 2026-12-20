import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const statuses = ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED'] as const;

export async function GET(request: Request) {
  const admin = await getCurrentUser();
  if (!admin) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (admin.role !== 'ADMIN') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  const url = new URL(request.url);
  const q = (url.searchParams.get('q') || '').trim().slice(0, 100);
  const rawStatus = url.searchParams.get('status');
  const status = statuses.includes(rawStatus as typeof statuses[number]) ? rawStatus as typeof statuses[number] : undefined;
  const page = Math.min(10000, Math.max(1, Number(url.searchParams.get('page')) || 1));
  const pageSize = 25;
  const where = {
    ...(status ? { status } : {}),
    ...(q ? { OR: [
      { orderNumber: { contains: q, mode: 'insensitive' as const } },
      { customer: { fullName: { contains: q, mode: 'insensitive' as const } } },
      { customer: { email: { contains: q, mode: 'insensitive' as const } } },
      { seller: { shopNameFr: { contains: q, mode: 'insensitive' as const } } },
    ] } : {}),
  };
  const [total, orders] = await prisma.$transaction([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize,
      select: {
        id: true, orderNumber: true, status: true, paymentMethod: true, paymentStatus: true,
        subtotalDzd: true, deliveryDzd: true, totalDzd: true, createdAt: true, updatedAt: true,
        shippingNameSnapshot: true, shippingPhoneSnapshot: true, shippingStreetSnapshot: true,
        shippingMunicipalitySnapshot: true, shippingWilayaSnapshot: true,
        customer: { select: { fullName: true, email: true, phone: true } },
        seller: { select: { shopNameFr: true, shopNameAr: true } },
        _count: { select: { items: true } },
      },
    }),
  ]);
  return NextResponse.json({ orders, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } }, {
    headers: { 'Cache-Control': 'private, no-store, max-age=0' },
  });
}
