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
  const role = url.searchParams.get('role');
  const status = url.searchParams.get('status');
  const page = Math.max(1, Math.min(10000, Number(url.searchParams.get('page')) || 1));
  const pageSize = 25;

  const where = {
    ...(q ? { OR: [
      { fullName: { contains: q, mode: 'insensitive' as const } },
      { email: { contains: q, mode: 'insensitive' as const } },
      { phone: { contains: q, mode: 'insensitive' as const } },
    ] } : {}),
    ...(role && ['CUSTOMER', 'SELLER', 'MODERATOR', 'ADMIN'].includes(role) ? { role: role as 'CUSTOMER' | 'SELLER' | 'MODERATOR' | 'ADMIN' } : {}),
    ...(status === 'active' ? { isActive: true } : status === 'inactive' ? { isActive: false } : {}),
  };

  const [total, users] = await prisma.$transaction([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize,
      select: { id: true, fullName: true, email: true, phone: true, role: true, isActive: true, preferredLocale: true, createdAt: true,
        seller: { select: { shopNameFr: true, shopNameAr: true, status: true } } },
    }),
  ]);

  return NextResponse.json({ users, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } }, {
    headers: { 'Cache-Control': 'private, no-store, max-age=0' },
  });
}
