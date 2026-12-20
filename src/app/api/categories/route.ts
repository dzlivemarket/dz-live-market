import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';

export async function GET() {
  const categories = await prisma.category.findMany({
    where: { parentId: null },
    orderBy: { nameFr: 'asc' },
    select: {
      id: true, slug: true, nameFr: true, nameAr: true,
      children: { orderBy: { nameFr: 'asc' }, select: { id: true, slug: true, nameFr: true, nameAr: true } },
    },
  });
  return NextResponse.json({ categories }, {
    headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=600' },
  });
}
