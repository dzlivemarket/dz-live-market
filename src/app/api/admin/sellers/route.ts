import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (user.role !== 'ADMIN') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  const applications = await prisma.seller.findMany({
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    select: {
      id: true,
      shopNameFr: true,
      shopNameAr: true,
      descriptionFr: true,
      descriptionAr: true,
      status: true,
      wilayaCode: true,
      municipalityCode: true,
      commissionRate: true,
      createdAt: true,
      user: { select: { id: true, fullName: true, email: true, phone: true, role: true, isActive: true } },
      wilaya: { select: { code: true, nameFr: true, nameAr: true } },
      municipality: { select: { code: true, nameFr: true, nameAr: true } },
    },
  });

  return NextResponse.json({ applications });
}
