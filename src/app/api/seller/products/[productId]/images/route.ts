import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';

const imageSchema = z.object({
  url: z.string().trim().url().max(2048).refine((value) => {
    try { return ['https:', 'http:'].includes(new URL(value).protocol); }
    catch { return false; }
  }, 'Image URL must use HTTP or HTTPS.'),
  altFr: z.string().trim().max(160).optional(),
  altAr: z.string().trim().max(160).optional(),
}).strict();

type RouteContext = { params: Promise<{ productId: string }> };

export async function POST(request: Request, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });

  const seller = await prisma.seller.findUnique({
    where: { userId: user.id },
    select: { id: true, status: true },
  });
  if (!seller || seller.status !== 'APPROVED') {
    return NextResponse.json({ error: 'APPROVED_SELLER_REQUIRED' }, { status: 403 });
  }

  const { productId } = await context.params;
  const product = await prisma.product.findFirst({
    where: { id: productId, sellerId: seller.id },
    select: { id: true, _count: { select: { images: true } } },
  });
  if (!product) return NextResponse.json({ error: 'PRODUCT_NOT_FOUND' }, { status: 404 });
  if (product._count.images >= 8) {
    return NextResponse.json({ error: 'IMAGE_LIMIT_REACHED', limit: 8 }, { status: 409 });
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = imageSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'INVALID_INPUT', details: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  const image = await prisma.productImage.create({
    data: { productId, ...parsed.data, sortOrder: product._count.images },
  });
  return NextResponse.json({ image }, { status: 201 });
}
