import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { PRODUCT_IMAGE_MAX_BYTES, uploadProductImage } from '@/lib/product-image-storage';

export const runtime = 'nodejs';

const metadataSchema = z.object({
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

  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > PRODUCT_IMAGE_MAX_BYTES + 64 * 1024) {
    return NextResponse.json({ error: 'IMAGE_TOO_LARGE', maxBytes: PRODUCT_IMAGE_MAX_BYTES }, { status: 413 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: 'INVALID_MULTIPART_FORM' }, { status: 400 });
  }

  const file = form.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'IMAGE_FILE_REQUIRED' }, { status: 400 });
  }
  if (file.size > PRODUCT_IMAGE_MAX_BYTES || file.size <= 0) {
    return NextResponse.json({ error: 'IMAGE_SIZE_INVALID', maxBytes: PRODUCT_IMAGE_MAX_BYTES }, { status: 413 });
  }

  const metadata = metadataSchema.safeParse({
    altFr: form.get('altFr') || undefined,
    altAr: form.get('altAr') || undefined,
  });
  if (!metadata.success) {
    return NextResponse.json({ error: 'INVALID_IMAGE_METADATA' }, { status: 400 });
  }

  try {
    const stored = await uploadProductImage(productId, file);
    try {
      const image = await prisma.productImage.create({
        data: {
          productId,
          url: stored.url,
          altFr: metadata.data.altFr,
          altAr: metadata.data.altAr,
          sortOrder: product._count.images,
        },
      });
      return NextResponse.json({ image }, { status: 201 });
    } catch {
      // Avoid leaving an unreferenced object when the database insert fails.
      // The storage helper deliberately hides provider internals from the API response.
      const { deleteProductImageObject } = await import('@/lib/product-image-storage');
      await deleteProductImageObject(stored.url).catch(() => false);
      throw new Error('IMAGE_RECORD_CREATE_FAILED');
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'IMAGE_SIZE_INVALID') {
      return NextResponse.json({ error: 'IMAGE_SIZE_INVALID', maxBytes: PRODUCT_IMAGE_MAX_BYTES }, { status: 413 });
    }
    if (message === 'IMAGE_FORMAT_INVALID') {
      return NextResponse.json({ error: 'UNSUPPORTED_IMAGE_FORMAT', allowed: ['JPEG', 'PNG', 'WEBP', 'GIF'] }, { status: 415 });
    }
    return NextResponse.json({ error: 'IMAGE_UPLOAD_FAILED' }, { status: 502 });
  }
}
