import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const streams = await prisma.liveStream.findMany({
    where: {
      status: 'LIVE',
      seller: { status: 'APPROVED', user: { isActive: true } },
    },
    orderBy: { startedAt: 'desc' },
    take: 60,
    select: {
      id: true,
      titleFr: true,
      titleAr: true,
      thumbnailUrl: true,
      startedAt: true,
      viewerCount: true,
      seller: {
        select: {
          id: true,
          shopNameFr: true,
          shopNameAr: true,
        },
      },
      pinnedProducts: {
        where: { isPinned: true },
        take: 4,
        select: {
          product: {
            select: {
              id: true,
              nameFr: true,
              nameAr: true,
              priceDzd: true,
              images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true } },
            },
          },
        },
      },
    },
  });

  return NextResponse.json({
    streams: streams.map(stream => ({
      ...stream,
      pinnedProducts: stream.pinnedProducts.map(item => ({
        ...item.product,
        priceDzd: item.product.priceDzd.toString(),
      })),
    })),
  }, { headers: { 'Cache-Control': 'public, s-maxage=10, stale-while-revalidate=30' } });
}
