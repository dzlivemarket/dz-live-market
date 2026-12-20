import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isAppLocale } from '@/lib/market';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const requestedLocale = searchParams.get('locale') ?? 'fr';
  if (!isAppLocale(requestedLocale)) {
    return NextResponse.json({ error: 'INVALID_LOCALE' }, { status: 400 });
  }

  const records = await prisma.wilaya.findMany({
    orderBy: { code: 'asc' },
    select: { code: true, nameFr: true, nameAr: true },
  });
  return NextResponse.json({
    wilayas: records.map((item) => ({
      code: item.code,
      name: requestedLocale === 'ar' ? item.nameAr : item.nameFr,
      nameFr: item.nameFr,
      nameAr: item.nameAr,
    })),
    count: records.length,
  }, {
    headers: { 'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400' },
  });
}
