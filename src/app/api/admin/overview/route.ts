import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (user.role !== 'ADMIN') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  const [
    users, activeUsers, sellers, pendingSellers, approvedSellers,
    products, activeProducts, streamsLive, orders, pendingOrders,
    recentOrders, recentSellers,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { isActive: true } }),
    prisma.seller.count(),
    prisma.seller.count({ where: { status: 'PENDING' } }),
    prisma.seller.count({ where: { status: 'APPROVED' } }),
    prisma.product.count(),
    prisma.product.count({ where: { status: 'ACTIVE' } }),
    prisma.liveStream.count({ where: { status: 'LIVE' } }),
    prisma.order.count(),
    prisma.order.count({ where: { status: 'PENDING' } }),
    prisma.order.findMany({
      take: 8,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, orderNumber: true, status: true, totalDzd: true, createdAt: true,
        customer: { select: { fullName: true } },
        seller: { select: { shopNameFr: true, shopNameAr: true } },
      },
    }),
    prisma.seller.findMany({
      take: 6,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, shopNameFr: true, shopNameAr: true, status: true, createdAt: true,
        user: { select: { fullName: true, email: true } },
        wilaya: { select: { nameFr: true, nameAr: true } },
      },
    }),
  ]);

  return NextResponse.json({
    stats: {
      users, activeUsers, sellers, pendingSellers, approvedSellers,
      products, activeProducts, streamsLive, orders, pendingOrders,
    },
    recentOrders,
    recentSellers,
  }, {
    headers: { 'Cache-Control': 'private, no-store, max-age=0' },
  });
}
