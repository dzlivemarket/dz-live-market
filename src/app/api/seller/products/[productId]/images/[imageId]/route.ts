import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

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
  const result = await prisma.productImage.deleteMany({
    where: { id: imageId, productId, product: { sellerId: seller.id } },
  });
  if (result.count === 0) return NextResponse.json({ error: 'IMAGE_NOT_FOUND' }, { status: 404 });
  return NextResponse.json({ success: true });
}
