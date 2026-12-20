import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';

type Context = { params: Promise<{ streamId: string }> };
const schema = z.object({ productId: z.string().min(1).max(128) }).strict();

export async function POST(request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (user.role !== 'SELLER') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  const seller = await prisma.seller.findUnique({
    where: { userId: user.id },
    select: { id: true, status: true },
  });
  if (!seller || seller.status !== 'APPROVED') {
    return NextResponse.json({ error: 'APPROVED_SELLER_REQUIRED' }, { status: 403 });
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });

  const { streamId } = await context.params;
  const stream = await prisma.liveStream.findFirst({
    where: { id: streamId, sellerId: seller.id, status: 'LIVE' },
    select: { id: true },
  });
  if (!stream) return NextResponse.json({ error: 'LIVE_STREAM_NOT_FOUND' }, { status: 404 });

  const product = await prisma.product.findFirst({
    where: {
      id: parsed.data.productId,
      sellerId: seller.id,
      status: 'ACTIVE',
      stock: { gt: 0 },
    },
    select: { id: true },
  });
  if (!product) return NextResponse.json({ error: 'ACTIVE_PRODUCT_NOT_AVAILABLE' }, { status: 404 });

  await prisma.streamProduct.upsert({
    where: { streamId_productId: { streamId, productId: product.id } },
    create: { streamId, productId: product.id, isPinned: true },
    update: { isPinned: true },
  });
  return NextResponse.json({ success: true });
}

export async function DELETE(request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (user.role !== 'SELLER') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  const seller = await prisma.seller.findUnique({
    where: { userId: user.id },
    select: { id: true, status: true },
  });
  if (!seller || seller.status !== 'APPROVED') {
    return NextResponse.json({ error: 'APPROVED_SELLER_REQUIRED' }, { status: 403 });
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });

  const { streamId } = await context.params;
  const stream = await prisma.liveStream.findFirst({
    where: { id: streamId, sellerId: seller.id, status: 'LIVE' },
    select: { id: true },
  });
  if (!stream) return NextResponse.json({ error: 'LIVE_STREAM_NOT_FOUND' }, { status: 404 });

  await prisma.streamProduct.deleteMany({
    where: { streamId, productId: parsed.data.productId },
  });
  return NextResponse.json({ success: true });
}
