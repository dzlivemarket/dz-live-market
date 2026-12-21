import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ streamId: string }> };

export async function GET(_request: Request, context: Context) {
  const { streamId } = await context.params;
  const stream = await prisma.liveStream.findFirst({
    where: { id: streamId, status: 'LIVE', seller: { status: 'APPROVED', user: { isActive: true } } },
    select: { id: true, sellerId: true },
  });
  if (!stream) return NextResponse.json({ error: 'LIVE_STREAM_NOT_FOUND' }, { status: 404 });

  const pins = await prisma.streamProduct.findMany({
    where: {
      streamId,
      isPinned: true,
      product: {
        sellerId: stream.sellerId,
        status: 'ACTIVE',
        stock: { gt: 0 },
        seller: { status: 'APPROVED', user: { isActive: true } },
      },
    },
    orderBy: { product: { createdAt: 'desc' } },
    take: 12,
    select: {
      product: {
        select: {
          id: true, nameFr: true, nameAr: true, priceDzd: true, stock: true,
          images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true } },
        },
      },
    },
  });

  return NextResponse.json({
    products: pins.map(({ product }) => ({
      ...product,
      priceDzd: product.priceDzd.toString(),
    })),
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}
