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
  const entityType = url.searchParams.get('entityType')?.trim().slice(0, 50);
  const action = url.searchParams.get('action')?.trim().slice(0, 80);
  const page = Math.max(1, Math.min(10000, Number(url.searchParams.get('page')) || 1));
  const pageSize = 50;
  const where = {
    ...(entityType ? { entityType } : {}),
    ...(action ? { action } : {}),
  };

  const [total, events] = await prisma.$transaction([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true, actorId: true, actorRole: true, action: true,
        entityType: true, entityId: true, metadata: true, createdAt: true,
        actor: { select: { fullName: true, email: true } },
      },
    }),
  ]);

  return NextResponse.json({
    events,
    pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) },
  }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } });
}
