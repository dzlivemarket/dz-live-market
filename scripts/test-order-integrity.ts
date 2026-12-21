import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma';

const port = 3189;
const baseUrl = `http://127.0.0.1:${port}`;
const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const password = 'CI-Order-Test-Password-2026!';
const emails = {
  customer: `ci-order-customer-${suffix}@example.test`,
  seller: `ci-order-seller-${suffix}@example.test`,
  otherSeller: `ci-order-other-seller-${suffix}@example.test`,
  admin: `ci-order-admin-${suffix}@example.test`,
};
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
  env: { ...process.env, NODE_ENV: 'production', SESSION_SECRET: process.env.SESSION_SECRET || 'ci-session-secret-at-least-32-characters-long' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let output = '';
server.stdout.on('data', chunk => { output += chunk.toString(); });
server.stderr.on('data', chunk => { output += chunk.toString(); });

async function waitForServer() {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`Next server exited early.\n${output}`);
    try { if ((await fetch(`${baseUrl}/api/auth/me`)).status === 401) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`Next server did not become ready.\n${output}`);
}
function cookie(response: Response) {
  const value = response.headers.getSetCookie().find(item => item.startsWith('dzlm_session='));
  assert.ok(value, 'Expected session cookie');
  return value.split(';', 1)[0];
}
async function api(path: string, session: string, method = 'GET', body?: unknown) {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: { Cookie: session, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function main() {
  const passwordHash = await bcrypt.hash(password, 10);
  const location = await prisma.wilaya.findFirst({ select: { code: true, municipalities: { take: 1, select: { code: true } } } });
  assert.ok(location?.municipalities[0], 'Geography seed is required');
  const municipalityCode = location.municipalities[0].code;
  const customer = await prisma.user.create({ data: { email: emails.customer, fullName: 'CI Order Customer', passwordHash, emailVerifiedAt: new Date() }, select: { id: true } });
  const sellerUser = await prisma.user.create({
    data: { email: emails.seller, fullName: 'CI Order Seller', passwordHash, emailVerifiedAt: new Date(), role: 'SELLER', seller: { create: {
      shopNameFr: 'CI Order Shop', wilayaCode: location.code, municipalityCode, status: 'APPROVED',
    } } }, select: { id: true, seller: { select: { id: true } } },
  });
  const otherSellerUser = await prisma.user.create({
    data: { email: emails.otherSeller, fullName: 'CI Other Order Seller', passwordHash, emailVerifiedAt: new Date(), role: 'SELLER', seller: { create: {
      shopNameFr: 'CI Other Order Shop', wilayaCode: location.code, municipalityCode, status: 'APPROVED',
    } } }, select: { id: true, seller: { select: { id: true } } },
  });
  const admin = await prisma.user.create({ data: { email: emails.admin, fullName: 'CI Order Admin', passwordHash, emailVerifiedAt: new Date(), role: 'ADMIN' }, select: { id: true } });
  const address = await prisma.address.create({ data: {
    userId: customer.id, fullName: 'CI Customer', phone: '0550000000', street: 'CI Test Street', municipalityCode,
  }, select: { id: true } });
  const category = await prisma.category.create({ data: {
    slug: `ci-order-${suffix}`, nameFr: 'CI Order Category', nameAr: 'فئة اختبار الطلبات',
  }, select: { id: true } });
  const product = await prisma.product.create({ data: {
    sellerId: sellerUser.seller!.id, categoryId: category.id, nameFr: 'CI Order Product',
    priceDzd: 100, stock: 8, status: 'ACTIVE',
  }, select: { id: true } });
  const otherProduct = await prisma.product.create({ data: {
    sellerId: otherSellerUser.seller!.id, categoryId: category.id, nameFr: 'CI Other Order Product',
    priceDzd: 200, stock: 10, status: 'ACTIVE',
  }, select: { id: true } });
  const checkoutProduct = await prisma.product.create({ data: {
    sellerId: sellerUser.seller!.id, categoryId: category.id, nameFr: 'CI Checkout Product',
    priceDzd: 150, stock: 5, status: 'ACTIVE',
  }, select: { id: true } });
  const previousDeliveryRate = await prisma.deliveryRate.findUnique({
    where: { municipalityCode }, select: { feeDzd: true, minDays: true, maxDays: true, isActive: true },
  });
  await prisma.deliveryRate.upsert({
    where: { municipalityCode },
    create: { municipalityCode, feeDzd: 250, minDays: 1, maxDays: 3, isActive: true },
    update: { feeDzd: 250, minDays: 1, maxDays: 3, isActive: true },
  });

  const orderIds: string[] = [];
  async function makeOrder(status: 'PENDING' | 'DELIVERED', sellerId: string, productId: string, paymentStatus: 'UNPAID' | 'PAID' = 'UNPAID') {
    const order = await prisma.order.create({ data: {
      orderNumber: `CI-${suffix}-${orderIds.length}`, customerId: customer.id, sellerId, addressId: address.id,
      shippingNameSnapshot: 'CI Customer', shippingPhoneSnapshot: '0550000000', shippingStreetSnapshot: 'CI Test Street',
      shippingMunicipalitySnapshot: 'CI Municipality', shippingWilayaSnapshot: 'CI Wilaya',
      status, paymentMethod: 'CASH_ON_DELIVERY', paymentStatus, subtotalDzd: 200, deliveryDzd: 100, totalDzd: 300,
      items: { create: [{ productId, productNameSnapshot: 'CI Product Snapshot', unitPriceDzd: 100, quantity: 2 }] },
    }, select: { id: true } });
    orderIds.push(order.id);
    return order.id;
  }

  try {
    const cancelOrder = await makeOrder('PENDING', sellerUser.seller!.id, product.id);
    const sellerOrder = await makeOrder('PENDING', sellerUser.seller!.id, product.id);
    const otherSellerOrder = await makeOrder('PENDING', otherSellerUser.seller!.id, otherProduct.id);
    const unpaidDeliveredOrder = await makeOrder('DELIVERED', sellerUser.seller!.id, product.id);
    const refundableOrder = await makeOrder('DELIVERED', sellerUser.seller!.id, product.id, 'PAID');

    // Four fixture orders reserve two units each. Model the post-checkout stock
    // before exercising the cancellation restoration path.
    await prisma.product.update({ where: { id: product.id }, data: { stock: 0 } });

    await waitForServer();
    const logins = await Promise.all([emails.customer, emails.seller, emails.otherSeller, emails.admin].map(email =>
      fetch(`${baseUrl}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) }),
    ));
    for (const response of logins) assert.equal(response.status, 200);
    const customerCookie = cookie(logins[0]);
    const sellerCookie = cookie(logins[1]);
    const adminCookie = cookie(logins[3]);

    // Checkout groups products by seller, aggregates duplicate product lines,
    // reserves stock atomically, and replays identical idempotency keys safely.
    const checkoutKey = `ci-checkout-${suffix}-0001`;
    const checkoutBody = {
      addressId: address.id,
      items: [
        { productId: checkoutProduct.id, quantity: 1 },
        { productId: checkoutProduct.id, quantity: 1 },
        { productId: otherProduct.id, quantity: 2 },
      ],
    };
    const checkoutResponse = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { Cookie: customerCookie, 'Content-Type': 'application/json', 'Idempotency-Key': checkoutKey },
      body: JSON.stringify(checkoutBody),
    });
    assert.equal(checkoutResponse.status, 201);
    const checkoutPayload = await checkoutResponse.json() as { orders: Array<{ id: string; sellerId?: string }>; count: number };
    assert.equal(checkoutPayload.count, 2, 'Checkout should create one order per seller.');
    orderIds.push(...checkoutPayload.orders.map(order => order.id));
    const checkoutOrders = await prisma.order.findMany({
      where: { id: { in: checkoutPayload.orders.map(order => order.id) } },
      select: { sellerId: true, items: { select: { productId: true, quantity: true } } },
    });
    assert.equal(checkoutOrders.length, 2);
    assert.ok(checkoutOrders.some(order =>
      order.sellerId === sellerUser.seller!.id &&
      order.items.length === 1 &&
      order.items[0].productId === checkoutProduct.id &&
      order.items[0].quantity === 2
    ), 'Duplicate lines for one seller product must be aggregated.');
    assert.ok(checkoutOrders.some(order =>
      order.sellerId === otherSellerUser.seller!.id &&
      order.items.length === 1 &&
      order.items[0].productId === otherProduct.id &&
      order.items[0].quantity === 2
    ), 'Products from another seller must be placed in a separate order.');
    assert.equal(await prisma.product.findUniqueOrThrow({ where: { id: checkoutProduct.id }, select: { stock: true } }).then(row => row.stock), 3);
    assert.equal(await prisma.product.findUniqueOrThrow({ where: { id: otherProduct.id }, select: { stock: true } }).then(row => row.stock), 8);

    const sellerNotificationsResponse = await api('/api/notifications', sellerCookie);
    assert.equal(sellerNotificationsResponse.status, 200);
    const sellerNotifications = await sellerNotificationsResponse.json() as { notifications: Array<{ type: string; href: string; dedupeKey: string }>; unreadCount: number };
    assert.equal(sellerNotifications.notifications.filter(item => item.type === 'NEW_ORDER' && item.href === '/seller/orders').length, 1,
      'Seller should receive one persisted notification for the new order.');
    assert.equal(sellerNotifications.unreadCount, 1);

    const replayResponse = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { Cookie: customerCookie, 'Content-Type': 'application/json', 'Idempotency-Key': checkoutKey },
      body: JSON.stringify(checkoutBody),
    });
    assert.equal(replayResponse.status, 200);
    assert.equal(replayResponse.headers.get('idempotency-replayed'), 'true');
    assert.equal((await replayResponse.json() as { count: number }).count, 2);
    assert.equal(await prisma.product.findUniqueOrThrow({ where: { id: checkoutProduct.id }, select: { stock: true } }).then(row => row.stock), 3);
    assert.equal(await prisma.product.findUniqueOrThrow({ where: { id: otherProduct.id }, select: { stock: true } }).then(row => row.stock), 8);

    // A seller account disabled after product publication must not accept new orders.
    await prisma.user.update({ where: { id: otherSellerUser.id }, data: { isActive: false } });
    const inactiveSellerCheckout = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { Cookie: customerCookie, 'Content-Type': 'application/json', 'Idempotency-Key': `ci-checkout-${suffix}-inactive` },
      body: JSON.stringify({ addressId: address.id, items: [{ productId: otherProduct.id, quantity: 1 }] }),
    });
    const inactiveSellerListing = await fetch(`${baseUrl}/api/products?productId=${encodeURIComponent(otherProduct.id)}`);
    assert.equal(inactiveSellerListing.status, 200);
    assert.equal((await inactiveSellerListing.json() as { products: unknown[] }).products.length, 0,
      'Inactive seller products must disappear from the public marketplace.');
    assert.equal(inactiveSellerCheckout.status, 409);
    assert.equal((await inactiveSellerCheckout.json() as { error: string }).error, 'PRODUCT_UNAVAILABLE');
    assert.equal(await prisma.product.findUniqueOrThrow({ where: { id: otherProduct.id }, select: { stock: true } }).then(row => row.stock), 8);
    await prisma.user.update({ where: { id: otherSellerUser.id }, data: { isActive: true } });

    const reusedKeyResponse = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { Cookie: customerCookie, 'Content-Type': 'application/json', 'Idempotency-Key': checkoutKey },
      body: JSON.stringify({ ...checkoutBody, notes: 'Different request body' }),
    });
    assert.equal(reusedKeyResponse.status, 409, 'An idempotency key must not be reused with a different request hash.');

    const insufficientResponse = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { Cookie: customerCookie, 'Content-Type': 'application/json', 'Idempotency-Key': `ci-checkout-${suffix}-0002` },
      body: JSON.stringify({ addressId: address.id, items: [{ productId: checkoutProduct.id, quantity: 4 }] }),
    });
    assert.equal(insufficientResponse.status, 409);
    assert.equal(await prisma.product.findUniqueOrThrow({ where: { id: checkoutProduct.id }, select: { stock: true } }).then(row => row.stock), 3);

    // Seller can advance only their own order, and cannot touch another seller's order.
    assert.equal((await api(`/api/seller/orders/${sellerOrder}`, sellerCookie, 'PATCH', { status: 'CONFIRMED' })).status, 200);
    const customerNotificationsResponse = await api('/api/notifications', customerCookie);
    assert.equal(customerNotificationsResponse.status, 200);
    const customerNotifications = await customerNotificationsResponse.json() as { notifications: Array<{ type: string; titleAr: string; href: string; dedupeKey: string }>; unreadCount: number };
    assert.ok(customerNotifications.notifications.some(item => item.type === 'ORDER_STATUS' && item.href === '/my-orders' && item.dedupeKey.includes(sellerOrder)),
      'Customer should receive a persisted notification when seller changes order status.');
    const markedRead = await api('/api/notifications', customerCookie, 'PATCH', { markAll: true });
    assert.equal(markedRead.status, 200);
    const afterRead = await api('/api/notifications', customerCookie);
    assert.equal((await afterRead.json() as { unreadCount: number }).unreadCount, 0,
      'Customer should be able to mark all their notifications as read.');
    const sellerAuditResponse = await api('/api/admin/audit-logs?entityType=ORDER&action=SELLER_ORDER_STATUS_CHANGED', adminCookie);
    assert.equal(sellerAuditResponse.status, 200);
    const sellerAuditPayload = await sellerAuditResponse.json() as {
      events: Array<{ actorId: string; actorRole: string; action: string; entityId: string; metadata: Record<string, unknown> | null }>;
    };
    assert.ok(sellerAuditPayload.events.some(event =>
      event.actorId === sellerUser.id &&
      event.actorRole === 'SELLER' &&
      event.action === 'SELLER_ORDER_STATUS_CHANGED' &&
      event.entityId === sellerOrder &&
      event.metadata?.previousStatus === 'PENDING' &&
      event.metadata?.newStatus === 'CONFIRMED'
    ), 'Seller order status changes must be recorded in the audit log.');
    assert.equal((await api(`/api/seller/orders/${otherSellerOrder}`, sellerCookie, 'PATCH', { status: 'CONFIRMED' })).status, 404);
    assert.equal((await api(`/api/seller/orders/${sellerOrder}`, sellerCookie, 'PATCH', { status: 'SHIPPED' })).status, 409);

    // Cancellation restores inventory exactly once, including on an idempotent repeat.
    assert.equal((await api(`/api/admin/orders/${cancelOrder}`, adminCookie, 'PATCH', { status: 'CANCELLED' })).status, 200);
    assert.equal(await prisma.product.findUniqueOrThrow({ where: { id: product.id }, select: { stock: true } }).then(row => row.stock), 2);
    assert.equal((await api(`/api/admin/orders/${cancelOrder}`, adminCookie, 'PATCH', { status: 'CANCELLED' })).status, 200);
    assert.equal(await prisma.product.findUniqueOrThrow({ where: { id: product.id }, select: { stock: true } }).then(row => row.stock), 2);
    assert.equal((await api(`/api/admin/orders/${cancelOrder}`, adminCookie, 'PATCH', { status: 'CONFIRMED' })).status, 409);

    // Payment/refund invariants: unpaid cannot be refunded; a paid delivered order can be returned and refunded.
    assert.equal((await api(`/api/admin/orders/${unpaidDeliveredOrder}`, adminCookie, 'PATCH', { paymentStatus: 'REFUNDED', status: 'RETURNED' })).status, 400);
    assert.equal((await api(`/api/admin/orders/${refundableOrder}`, adminCookie, 'PATCH', { status: 'RETURNED', paymentStatus: 'REFUNDED' })).status, 200);
    const finalRefunded = await prisma.order.findUniqueOrThrow({ where: { id: refundableOrder }, select: { status: true, paymentStatus: true } });
    assert.deepEqual(finalRefunded, { status: 'RETURNED', paymentStatus: 'REFUNDED' });

    console.log('Order integration tests passed: multi-seller checkout, persistent seller/customer notifications, read state, duplicate-line aggregation, idempotent replay, stock reservation, seller audit, ownership, transitions, single inventory restoration, and payment/refund invariants.');
  } finally {
    server.kill('SIGTERM');
    if (orderIds.length) await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    await prisma.product.deleteMany({ where: { id: { in: [product.id, otherProduct.id, checkoutProduct.id] } } });
    if (previousDeliveryRate) {
      await prisma.deliveryRate.update({
        where: { municipalityCode },
        data: previousDeliveryRate,
      });
    } else {
      await prisma.deliveryRate.deleteMany({ where: { municipalityCode } });
    }
    await prisma.category.deleteMany({ where: { id: category.id } });
    await prisma.user.deleteMany({ where: { id: { in: [customer.id, sellerUser.id, otherSellerUser.id, admin.id] } } });
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
  server.kill('SIGTERM');
  void prisma.$disconnect();
});
