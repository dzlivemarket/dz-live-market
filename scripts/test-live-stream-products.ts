import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma';

const port = 3192;
const baseUrl = `http://127.0.0.1:${port}`;
const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const password = 'CI-Live-Products-Password-2026!';
const ownerEmail = `ci-live-products-owner-${suffix}@example.test`;
const otherEmail = `ci-live-products-other-${suffix}@example.test`;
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
    if (server.exitCode !== null) throw new Error(`Next server exited early.\\n${output}`);
    try { if ((await fetch(`${baseUrl}/api/auth/me`)).status === 401) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`Next server did not become ready.\\n${output}`);
}
async function login(email: string) {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(response.status, 200);
  const value = response.headers.getSetCookie().find(cookie => cookie.startsWith('dzlm_session='));
  assert.ok(value, 'Expected authenticated session cookie.');
  return value.split(';', 1)[0];
}
async function api(path: string, cookie: string, method = 'GET', body?: unknown) {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: { Cookie: cookie, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function main() {
  const passwordHash = await bcrypt.hash(password, 10);
  const location = await prisma.wilaya.findFirst({ select: { code: true, municipalities: { take: 1, select: { code: true } } } });
  assert.ok(location?.municipalities[0], 'Geography seed is required.');
  const category = await prisma.category.create({
    data: { slug: `ci-live-products-${suffix}`, nameFr: 'CI Live Products', nameAr: 'منتجات اختبار البث' },
    select: { id: true },
  });
  let ownerId: string | undefined;
  let otherId: string | undefined;
  let streamId: string | undefined;
  const productIds: string[] = [];
  let otherProductId: string | undefined;

  try {
    const owner = await prisma.user.create({
      data: {
        email: ownerEmail, fullName: 'CI Live Products Owner', passwordHash,
        emailVerifiedAt: new Date(), role: 'SELLER',
        seller: { create: {
          shopNameFr: 'CI Live Products Shop', wilayaCode: location.code,
          municipalityCode: location.municipalities[0].code, status: 'APPROVED',
        } },
      },
      select: { id: true, seller: { select: { id: true } } },
    });
    ownerId = owner.id;
    const other = await prisma.user.create({
      data: {
        email: otherEmail, fullName: 'CI Other Seller', passwordHash,
        emailVerifiedAt: new Date(), role: 'SELLER',
        seller: { create: {
          shopNameFr: 'CI Other Shop', wilayaCode: location.code,
          municipalityCode: location.municipalities[0].code, status: 'APPROVED',
        } },
      },
      select: { id: true, seller: { select: { id: true } } },
    });
    otherId = other.id;

    const products = await prisma.product.createManyAndReturn({
      data: Array.from({ length: 13 }, (_, index) => ({
        sellerId: owner.seller!.id,
        categoryId: category.id,
        nameFr: `CI Live Product ${index + 1}`,
        priceDzd: 100 + index,
        stock: 5,
        status: 'ACTIVE' as const,
      })),
      select: { id: true },
    });
    productIds.push(...products.map(product => product.id));
    const otherProduct = await prisma.product.create({
      data: {
        sellerId: other.seller!.id, categoryId: category.id,
        nameFr: 'CI Foreign Product', priceDzd: 500, stock: 5, status: 'ACTIVE',
      },
      select: { id: true },
    });
    otherProductId = otherProduct.id;

    const stream = await prisma.liveStream.create({
      data: {
        sellerId: owner.seller!.id, titleFr: 'CI Live Product Stream',
        status: 'LIVE', providerRoomId: `ci-live-products-${suffix}`, startedAt: new Date(),
      },
      select: { id: true },
    });
    streamId = stream.id;
    // Simulate a legacy or corrupted cross-seller pin directly in the database.
    await prisma.streamProduct.create({
      data: { streamId: stream.id, productId: otherProduct.id, isPinned: true },
    });

    await waitForServer();
    const cookie = await login(ownerEmail);
    const path = `/api/seller/streams/${streamId}/products`;

    const forbiddenProduct = await api(path, cookie, 'POST', { productId: otherProductId });
    assert.equal(forbiddenProduct.status, 404, 'Seller must not pin another seller product.');

    for (const productId of productIds.slice(0, 12)) {
      const response = await api(path, cookie, 'POST', { productId });
      assert.equal(response.status, 200, 'The first twelve active products should be pinnable.');
    }
    const duplicate = await api(path, cookie, 'POST', { productId: productIds[0] });
    assert.equal(duplicate.status, 200, 'Pinning an already pinned product must be idempotent.');

    const overflow = await api(path, cookie, 'POST', { productId: productIds[12] });
    assert.equal(overflow.status, 409);
    assert.equal((await overflow.json() as { error: string }).error, 'STREAM_PRODUCT_PIN_LIMIT');

    const publicPins = await api(`/api/streams/${streamId}/products`, cookie);
    assert.equal(publicPins.status, 200);
    const publicPinPayload = await publicPins.json() as { products: Array<{ id: string }> };
    assert.equal(publicPinPayload.products.length, 12);
    assert.ok(!publicPinPayload.products.some(product => product.id === otherProductId),
      'Public live product listing must filter even a corrupted cross-seller pin.');

    const removed = await api(path, cookie, 'DELETE', { productId: productIds[0] });
    assert.equal(removed.status, 200);
    const replacement = await api(path, cookie, 'POST', { productId: productIds[12] });
    assert.equal(replacement.status, 200, 'Removing a pin should free one of the twelve slots.');

    await prisma.liveStream.update({ where: { id: streamId }, data: { status: 'ENDED', endedAt: new Date() } });
    const afterEnd = await api(path, cookie, 'POST', { productId: productIds[0] });
    assert.equal(afterEnd.status, 404, 'Ended streams must not accept new product pins.');

    console.log('Live stream product integration tests passed: seller ownership, twelve-product cap, idempotent pins, unpin replacement and ended stream rejection.');
  } finally {
    server.kill('SIGTERM');
    if (streamId) await prisma.liveStream.deleteMany({ where: { id: streamId } });
    if (ownerId || otherId) await prisma.user.deleteMany({ where: { id: { in: [ownerId, otherId].filter((id): id is string => Boolean(id)) } } });
    await prisma.category.deleteMany({ where: { id: category.id } });
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
  server.kill('SIGTERM');
  void prisma.$disconnect();
});
