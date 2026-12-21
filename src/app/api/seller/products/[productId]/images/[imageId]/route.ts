import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { deleteProductImageObject } from '@/lib/product-image-storage';

export const runtime = 'nodejs';

type RouteContext = { params: Promise<{ productId: string; imageId: string }> };

export async function DELETE(_request: Request, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });

  const seller = await prisma.seller.findUnique({
    where: { userId: user.id },
    select: { id: true, status: true },
  });
  if (!seller || seller.status !== 'APPROVED') {
    return NextResponse.json({ error: 'APPROVED_SELLER_REQUIRED' }, { status: 403 });
  }

  const { productId, imageId } = await context.params;
  const image = await prisma.productImage.findFirst({
    where: { id: imageId, productId, product: { sellerId: seller.id } },
    select: { id: true, url: true },
  });
  if (!image) return NextResponse.json({ error: 'IMAGE_NOT_FOUND' }, { status: 404 });

  await prisma.productImage.delete({ where: { id: image.id } });
  // Database deletion remains authoritative; a failed remote delete is an orphaned object,
  // not a reason to restore a broken image record.
  const storageDeleted = await deleteProductImageObject(image.url).catch(() => false);
  return NextResponse.json({ success: true, storageDeleted });
}
