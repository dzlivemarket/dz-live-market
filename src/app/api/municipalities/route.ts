import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isAppLocale } from '@/lib/market';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const wilayaCode = searchParams.get('wilayaCode');
  const requestedLocale = searchParams.get('locale') ?? 'fr';

  if (!wilayaCode || !/^\\d{2}$/.test(wilayaCode)) {
    return NextResponse.json({ error: 'INVALID_WILAYA_CODE' }, { status: 400 });
  }
  if (!isAppLocale(requestedLocale)) {
    return NextResponse.json({ error: 'INVALID_LOCALE' }, { status: 400 });
  }

  const wilaya = await prisma.wilaya.findUnique({
    where: { code: wilayaCode },
    select: { code: true },
  });
  if (!wilaya) return NextResponse.json({ error: 'WILAYA_NOT_FOUND' }, { status: 404 });

  const records = await prisma.municipality.findMany({
    where: { wilayaCode },
    orderBy: { nameFr: 'asc' },
    select: { code: true, nameFr: true, nameAr: true },
  });
  return NextResponse.json({
    wilayaCode,
    municipalities: records.map((item) => ({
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
