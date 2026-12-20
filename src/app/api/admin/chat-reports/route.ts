import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (user.role !== 'ADMIN' && user.role !== 'MODERATOR') {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }
  const reports = await prisma.chatMessageReport.findMany({
    where: { status: 'OPEN' },
    orderBy: { createdAt: 'asc' },
    take: 100,
    select: {
      id: true, reason: true, createdAt: true,
      reporter: { select: { fullName: true } },
      message: {
        select: {
          id: true, body: true, isHidden: true,
          user: { select: { fullName: true } },
          stream: { select: { id: true, titleFr: true, titleAr: true } },
        },
      },
    },
  });
  return NextResponse.json({ reports }, { headers: { 'Cache-Control': 'private, no-store' } });
}

