import { NextResponse } from 'next/server';
import { Prisma } from '@/generated/prisma/client';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';

type Context = { params: Promise<{ streamId: string }> };
const schema = z.object({ productId: z.string().min(1).max(128) }).strict();
const MAX_PINNED_PRODUCTS = 12;

export async function POST(request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (user.role !== 'SELLER') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  const body: unknown = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });

  const { streamId } = await context.params;
  try {
    const result = await prisma.$transaction(async tx => {
      const seller = await tx.seller.findFirst({
        where: { userId: user.id, status: 'APPROVED', user: { isActive: true, role: 'SELLER' } },
        select: { id: true },
      });
      if (!seller) return { kind: 'forbidden' as const };

      const stream = await tx.liveStream.findFirst({
        where: {
          id: streamId,
          sellerId: seller.id,
          status: 'LIVE',
          seller: { status: 'APPROVED', user: { isActive: true, role: 'SELLER' } },
        },
        select: { id: true },
      });
      if (!stream) return { kind: 'stream_missing' as const };

      const product = await tx.product.findFirst({
        where: {
          id: parsed.data.productId,
          sellerId: seller.id,
          status: 'ACTIVE',
          stock: { gt: 0 },
        },
        select: { id: true },
      });
      if (!product) return { kind: 'product_missing' as const };

      const existing = await tx.streamProduct.findUnique({
        where: { streamId_productId: { streamId, productId: product.id } },
        select: { isPinned: true },
      });
      if (existing?.isPinned) return { kind: 'already_pinned' as const };

      const count = await tx.streamProduct.count({
        where: {
          streamId,
          isPinned: true,
          product: {
            sellerId: seller.id,
            status: 'ACTIVE',
            stock: { gt: 0 },
            seller: { status: 'APPROVED', user: { isActive: true } },
          },
        },
      });
      if (count >= MAX_PINNED_PRODUCTS) return { kind: 'limit' as const };

      await tx.streamProduct.upsert({
        where: { streamId_productId: { streamId, productId: product.id } },
        create: { streamId, productId: product.id, isPinned: true },
        update: { isPinned: true },
      });
      return { kind: 'pinned' as const };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (result.kind === 'forbidden') {
      return NextResponse.json({ error: 'APPROVED_SELLER_REQUIRED' }, { status: 403 });
    }
    if (result.kind === 'stream_missing') {
      return NextResponse.json({ error: 'LIVE_STREAM_NOT_FOUND' }, { status: 404 });
    }
    if (result.kind === 'product_missing') {
      return NextResponse.json({ error: 'ACTIVE_PRODUCT_NOT_AVAILABLE' }, { status: 404 });
    }
    if (result.kind === 'limit') {
      return NextResponse.json({ error: 'STREAM_PRODUCT_PIN_LIMIT', limit: MAX_PINNED_PRODUCTS }, { status: 409 });
    }
    return NextResponse.json({ success: true, alreadyPinned: result.kind === 'already_pinned' });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
      return NextResponse.json({ error: 'STREAM_PRODUCT_PIN_CONFLICT_RETRY' }, { status: 409 });
    }
    throw error;
  }
}

export async function DELETE(request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (user.role !== 'SELLER') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  const seller = await prisma.seller.findFirst({
    where: { userId: user.id, status: 'APPROVED', user: { isActive: true, role: 'SELLER' } },
    select: { id: true },
  });
  if (!seller) return NextResponse.json({ error: 'APPROVED_SELLER_REQUIRED' }, { status: 403 });

  const body: unknown = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });

  const { streamId } = await context.params;
  const stream = await prisma.liveStream.findFirst({
    where: { id: streamId, sellerId: seller.id, status: 'LIVE' },
    select: { id: true },
  });
  if (!stream) return NextResponse.json({ error: 'LIVE_STREAM_NOT_FOUND' }, { status: 404 });

  await prisma.streamProduct.updateMany({
    where: { streamId, productId: parsed.data.productId, isPinned: true },
    data: { isPinned: false },
  });
  return NextResponse.json({ success: true });
}
