import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const municipalityCode = new URL(request.url).searchParams.get('municipalityCode') || '';
  if (!municipalityCode || municipalityCode.length > 32) {
    return NextResponse.json({ error: 'INVALID_MUNICIPALITY' }, { status: 400 });
  }
  const rate = await prisma.deliveryRate.findUnique({
    where: { municipalityCode },
    select: { feeDzd: true, minDays: true, maxDays: true, isActive: true },
  });
  if (!rate || !rate.isActive) return NextResponse.json({ available: false }, { status: 404 });
  return NextResponse.json({
    available: true, feeDzd: rate.feeDzd.toString(), minDays: rate.minDays, maxDays: rate.maxDays,
  }, { headers: { 'Cache-Control': 'private, max-age=60' } });
}
