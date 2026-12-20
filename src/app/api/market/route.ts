import { NextResponse } from 'next/server';
import { MARKET } from '@/lib/market';

export const runtime = 'nodejs';

export async function GET() {
  return NextResponse.json({
    countryCode: MARKET.countryCode,
    currency: MARKET.currency,
    currencyDisplay: MARKET.currencyDisplay,
    timeZone: MARKET.timeZone,
    defaultLocale: MARKET.defaultLocale,
    supportedLocales: MARKET.supportedLocales,
    wilayaCount: MARKET.wilayaCount,
  }, {
    headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=600' },
  });
}
