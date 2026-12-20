import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export async function GET() {
  return NextResponse.json({
    status: 'ok',
    application: 'DZ Live Market',
    market: 'DZ',
    currency: 'DZD',
    defaultLocale: 'fr',
    supportedLocales: ['fr', 'ar'],
    timezone: 'Africa/Algiers',
  }, { headers: { 'Cache-Control': 'no-store' } });
}
