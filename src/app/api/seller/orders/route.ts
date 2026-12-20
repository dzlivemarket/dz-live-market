import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const statuses = ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED'] as const;

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (user.role !== 'SELLER') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  const seller = await prisma.seller.findUnique({
    where: { userId: user.id },
    select: { id: true, status: true },
  });
  if (!seller || seller.status !== 'APPROVED') {
    return NextResponse.json({ error: 'APPROVED_SELLER_REQUIRED' }, { status: 403 });
  }

  const url = new URL(request.url);
  const q = (url.searchParams.get('q') || '').trim().slice(0, 100);
  const rawStatus = url.searchParams.get('status');
  const status = statuses.includes(rawStatus as typeof statuses[number])
    ? rawStatus as typeof statuses[number]
    : undefined;
  const page = Math.min(10000, Math.max(1, Number(url.searchParams.get('page')) || 1));
  const pageSize = 20;
  const where = {
    sellerId: seller.id,
    ...(status ? { status } : {}),
    ...(q ? {
      OR: [
        { orderNumber: { contains: q, mode: 'insensitive' as const } },
        { shippingNameSnapshot: { contains: q, mode: 'insensitive' as const } },
        { shippingPhoneSnapshot: { contains: q, mode: 'insensitive' as const } },
      ],
    } : {}),
  };

  const [total, orders] = await prisma.$transaction([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        orderNumber: true,
        status: true,
        paymentMethod: true,
        paymentStatus: true,
        subtotalDzd: true,
        deliveryDzd: true,
        totalDzd: true,
        createdAt: true,
        updatedAt: true,
        shippingNameSnapshot: true,
        shippingPhoneSnapshot: true,
        shippingStreetSnapshot: true,
        shippingMunicipalitySnapshot: true,
        shippingWilayaSnapshot: true,
        shippingPostalCodeSnapshot: true,
        items: {
          select: {
            id: true,
            productNameSnapshot: true,
            unitPriceDzd: true,
            quantity: true,
          },
        },
      },
    }),
  ]);

  return NextResponse.json({
    orders,
    pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) },
  }, {
    headers: { 'Cache-Control': 'private, no-store, max-age=0' },
  });
}
