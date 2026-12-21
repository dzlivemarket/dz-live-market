import { createHash, randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { Prisma } from '@/generated/prisma/client';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createOrderInputSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const orders = await prisma.order.findMany({
    where: { customerId: user.id },
    orderBy: { createdAt: 'desc' },
    take: 50,
    select: {
      id: true, orderNumber: true, status: true, paymentMethod: true, paymentStatus: true,
      subtotalDzd: true, deliveryDzd: true, totalDzd: true, createdAt: true,
      shippingNameSnapshot: true, shippingPhoneSnapshot: true, shippingStreetSnapshot: true,
      shippingMunicipalitySnapshot: true, shippingWilayaSnapshot: true,
      seller: { select: { shopNameFr: true, shopNameAr: true } },
      items: { select: { productNameSnapshot: true, unitPriceDzd: true, quantity: true } },
    },
  });
  return NextResponse.json({ orders }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });

  const idempotencyKey = request.headers.get('Idempotency-Key')?.trim() || '';
  if (!/^[A-Za-z0-9._:-]{16,128}$/.test(idempotencyKey)) {
    return NextResponse.json({ error: 'IDEMPOTENCY_KEY_REQUIRED' }, { status: 400 });
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = createOrderInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'INVALID_INPUT', details: parsed.error.flatten().fieldErrors }, { status: 400 });
  }

  const requestHash = createHash('sha256').update(JSON.stringify(parsed.data)).digest('hex');
  const quantities = new Map<string, number>();
  for (const item of parsed.data.items) {
    quantities.set(item.productId, (quantities.get(item.productId) || 0) + item.quantity);
  }
  if ([...quantities.values()].some(quantity => quantity > 50)) {
    return NextResponse.json({ error: 'QUANTITY_LIMIT_EXCEEDED' }, { status: 400 });
  }

  try {
    const responsePayload = await prisma.$transaction(async tx => {
      await tx.checkoutIdempotency.create({
        data: { customerId: user.id, key: idempotencyKey, requestHash },
      });

      const address = await tx.address.findFirst({
        where: { id: parsed.data.addressId, userId: user.id },
        select: {
          id: true, fullName: true, phone: true, street: true, postalCode: true,
          municipalityCode: true,
          municipality: {
            select: {
              code: true, nameFr: true, wilaya: { select: { nameFr: true } },
              deliveryRate: { select: { feeDzd: true, isActive: true, minDays: true, maxDays: true } },
            },
          },
        },
      });
      if (!address) throw new Error('ADDRESS_NOT_FOUND');
      const deliveryRate = address.municipality.deliveryRate;
      if (!deliveryRate || !deliveryRate.isActive) throw new Error('DELIVERY_UNAVAILABLE');

      const productIds = [...quantities.keys()];
      const products = await tx.product.findMany({
        where: {
          id: { in: productIds },
          status: 'ACTIVE',
          seller: { status: 'APPROVED', user: { isActive: true, role: 'SELLER' } },
        },
        select: {
          id: true, sellerId: true, nameFr: true, priceDzd: true, stock: true,
          seller: { select: { id: true, userId: true, status: true } },
        },
      });
      if (products.length !== productIds.length) throw new Error('PRODUCT_UNAVAILABLE');

      const grouped = new Map<string, typeof products>();
      for (const product of products) {
        const list = grouped.get(product.sellerId) || [];
        list.push(product);
        grouped.set(product.sellerId, list);
      }

      const orders = [];
      for (const [sellerId, sellerProducts] of grouped) {
        let subtotal = new Prisma.Decimal(0);
        const orderItems = [];
        for (const product of sellerProducts) {
          const quantity = quantities.get(product.id)!;
          subtotal = subtotal.add(product.priceDzd.mul(quantity));
          const changed = await tx.product.updateMany({
            where: { id: product.id, sellerId, status: 'ACTIVE', stock: { gte: quantity } },
            data: { stock: { decrement: quantity } },
          });
          if (changed.count !== 1) throw new Error('INSUFFICIENT_STOCK');
          orderItems.push({
            productId: product.id,
            productNameSnapshot: product.nameFr,
            unitPriceDzd: product.priceDzd,
            quantity,
          });
        }
        const delivery = new Prisma.Decimal(deliveryRate.feeDzd);
        const total = subtotal.add(delivery);
        const order = await tx.order.create({
          data: {
            orderNumber: 'DZ-' + randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase(),
            customerId: user.id,
            sellerId,
            addressId: address.id,
            shippingNameSnapshot: address.fullName,
            shippingPhoneSnapshot: address.phone,
            shippingStreetSnapshot: address.street,
            shippingMunicipalitySnapshot: address.municipality.nameFr,
            shippingWilayaSnapshot: address.municipality.wilaya.nameFr,
            shippingPostalCodeSnapshot: address.postalCode,
            status: 'PENDING',
            paymentMethod: 'CASH_ON_DELIVERY',
            paymentStatus: 'UNPAID',
            subtotalDzd: subtotal,
            deliveryDzd: delivery,
            totalDzd: total,
            notes: parsed.data.notes,
            items: { create: orderItems },
          },
          select: { id: true, orderNumber: true, status: true, subtotalDzd: true, deliveryDzd: true, totalDzd: true },
        });
        await tx.notification.createMany({
          data: [{
            userId: sellerProducts[0].seller.userId,
            type: 'NEW_ORDER',
            titleFr: 'Nouvelle commande reçue',
            titleAr: 'طلب جديد',
            bodyFr: `La commande ${order.orderNumber} attend votre confirmation.`,
            bodyAr: `الطلب ${order.orderNumber} ينتظر تأكيدك.`,
            href: '/seller/orders',
            dedupeKey: `new-order:${order.id}`,
          }],
          skipDuplicates: true,
        });
        orders.push({
          ...order,
          subtotalDzd: order.subtotalDzd.toString(),
          deliveryDzd: order.deliveryDzd.toString(),
          totalDzd: order.totalDzd.toString(),
        });
      }

      const payload = { orders, count: orders.length };
      await tx.checkoutIdempotency.update({
        where: { customerId_key: { customerId: user.id, key: idempotencyKey } },
        data: { response: payload },
      });
      return payload;
    }, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      maxWait: 10000,
      timeout: 20000,
    });

    return NextResponse.json(responsePayload, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const previous = await prisma.checkoutIdempotency.findUnique({
        where: { customerId_key: { customerId: user.id, key: idempotencyKey } },
        select: { requestHash: true, response: true },
      });
      if (previous) {
        if (previous.requestHash !== requestHash) {
          return NextResponse.json({ error: 'IDEMPOTENCY_KEY_REUSED' }, { status: 409 });
        }
        if (previous.response) {
          return NextResponse.json(previous.response, {
            status: 200,
            headers: { 'Idempotency-Replayed': 'true', 'Cache-Control': 'private, no-store' },
          });
        }
        return NextResponse.json({ error: 'CHECKOUT_IN_PROGRESS_RETRY' }, { status: 409 });
      }
    }

    const reason = error instanceof Error ? error.message : '';
    const known: Record<string, { status: number; message: string }> = {
      ADDRESS_NOT_FOUND: { status: 404, message: 'ADDRESS_NOT_FOUND' },
      DELIVERY_UNAVAILABLE: { status: 400, message: 'DELIVERY_UNAVAILABLE' },
      PRODUCT_UNAVAILABLE: { status: 409, message: 'PRODUCT_UNAVAILABLE' },
      INSUFFICIENT_STOCK: { status: 409, message: 'INSUFFICIENT_STOCK' },
    };
    const mapped = known[reason];
    if (mapped) return NextResponse.json({ error: mapped.message }, { status: mapped.status });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
      return NextResponse.json({ error: 'CHECKOUT_CONFLICT_RETRY' }, { status: 409 });
    }
    throw error;
  }
}
