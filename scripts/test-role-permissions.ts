import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma';

const port = 3188;
const baseUrl = `http://127.0.0.1:${port}`;
const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const password = 'CI-Role-Test-Password-2026!';
const accounts = {
  customer: `ci-customer-${suffix}@example.test`,
  seller: `ci-seller-${suffix}@example.test`,
  admin: `ci-admin-${suffix}@example.test`,
  secondSeller: `ci-second-seller-${suffix}@example.test`,
};
const server = spawn(
  process.execPath,
  ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)],
  {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      SESSION_SECRET: process.env.SESSION_SECRET || 'ci-session-secret-at-least-32-characters-long',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  },
);

let serverOutput = '';
server.stdout.on('data', chunk => { serverOutput += chunk.toString(); });
server.stderr.on('data', chunk => { serverOutput += chunk.toString(); });

async function waitForServer() {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`Next.js server exited early.\n${serverOutput}`);
    try {
      const response = await fetch(`${baseUrl}/api/auth/me`);
      if (response.status === 401) return;
    } catch {
      // Wait until the production server is ready.
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`Next.js server did not become ready.\n${serverOutput}`);
}

function sessionCookie(response: Response) {
  const value = response.headers.getSetCookie().find(cookie => cookie.startsWith('dzlm_session='));
  assert.ok(value, 'Expected an httpOnly session cookie.');
  return value.split(';', 1)[0];
}

async function request(path: string, cookie: string, method = 'GET', body?: unknown) {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Cookie: cookie,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function main() {
  const passwordHash = await bcrypt.hash(password, 10);
  const wilaya = await prisma.wilaya.findFirst({
    select: { code: true, municipalities: { take: 1, select: { code: true } } },
  });
  assert.ok(wilaya?.municipalities[0], 'Seeded Algerian municipality is required for the seller fixture.');

  const customer = await prisma.user.create({
    data: { email: accounts.customer, fullName: 'CI Customer', passwordHash, emailVerifiedAt: new Date(), role: 'CUSTOMER' },
    select: { id: true },
  });
  const sellerUser = await prisma.user.create({
    data: {
      email: accounts.seller, fullName: 'CI Seller', passwordHash, emailVerifiedAt: new Date(), role: 'SELLER',
      seller: {
        create: {
          shopNameFr: 'CI Test Shop',
          wilayaCode: wilaya.code,
          municipalityCode: wilaya.municipalities[0].code,
          status: 'APPROVED',
        },
      },
    },
    select: { id: true },
  });
  const secondSellerUser = await prisma.user.create({
    data: {
      email: accounts.secondSeller, fullName: 'CI Second Seller', passwordHash, emailVerifiedAt: new Date(), role: 'SELLER',
      seller: {
        create: {
          shopNameFr: 'CI Second Test Shop',
          wilayaCode: wilaya.code,
          municipalityCode: wilaya.municipalities[0].code,
          status: 'APPROVED',
        },
      },
    },
    select: { id: true, seller: { select: { id: true } } },
  });
  const testCategorySlug = `ci-role-test-${suffix}`;
  const category = await prisma.category.create({
    data: { slug: testCategorySlug, nameFr: 'CI Test Category', nameAr: 'فئة اختبار' },
    select: { id: true },
  });
  const ownDraft = await prisma.product.create({
    data: {
      sellerId: (await prisma.seller.findUniqueOrThrow({ where: { userId: sellerUser.id }, select: { id: true } })).id,
      categoryId: category.id, nameFr: 'CI Seller Draft', priceDzd: 100, stock: 5, status: 'DRAFT',
    }, select: { id: true },
  });
  const otherDraft = await prisma.product.create({
    data: {
      sellerId: secondSellerUser.seller!.id,
      categoryId: category.id, nameFr: 'CI Other Seller Draft', priceDzd: 200, stock: 7, status: 'DRAFT',
    }, select: { id: true },
  });
  const admin = await prisma.user.create({
    data: { email: accounts.admin, fullName: 'CI Admin', passwordHash, emailVerifiedAt: new Date(), role: 'ADMIN' },
    select: { id: true },
  });

  try {
    await waitForServer();

    const [customerLogin, sellerLogin, adminLogin, secondSellerLogin] = await Promise.all(
      [accounts.customer, accounts.seller, accounts.admin, accounts.secondSeller].map(email =>
        fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        }),
      ),
    );
    assert.equal(customerLogin.status, 200);
    assert.equal(sellerLogin.status, 200);
    assert.equal(adminLogin.status, 200);
    assert.equal(secondSellerLogin.status, 200);

    const customerCookie = sessionCookie(customerLogin);
    const sellerCookie = sessionCookie(sellerLogin);
    const adminCookie = sessionCookie(adminLogin);
    const secondSellerCookie = sessionCookie(secondSellerLogin);

    // Customer: own customer area only; no seller or administration access.
    assert.equal((await request('/api/orders', customerCookie)).status, 200);
    assert.equal((await request('/api/admin/overview', customerCookie)).status, 403);
    assert.equal((await request('/api/admin/users', customerCookie)).status, 403);
    assert.equal((await request('/api/admin/audit-logs', customerCookie)).status, 403);
    assert.equal((await request('/api/seller/orders', customerCookie)).status, 403);
    assert.equal((await request('/api/seller/products', customerCookie)).status, 403);

    // Approved seller: seller workspace only; no platform administration access.
    assert.equal((await request('/api/seller/orders', sellerCookie)).status, 200);
    assert.equal((await request('/api/seller/products', sellerCookie)).status, 200);
    assert.equal((await request(`/api/seller/products/${ownDraft.id}`, sellerCookie, 'PATCH', { nameFr: 'CI Updated Own Draft' })).status, 200);
    assert.equal((await request(`/api/seller/products/${otherDraft.id}`, sellerCookie, 'PATCH', { nameFr: 'CI Unauthorized Edit' })).status, 404);
    assert.equal((await request(`/api/seller/products/${otherDraft.id}`, sellerCookie, 'DELETE')).status, 404);
    assert.equal((await request(`/api/seller/products/${ownDraft.id}`, sellerCookie, 'DELETE')).status, 200);
    assert.equal((await request(`/api/seller/products/${otherDraft.id}`, secondSellerCookie, 'DELETE')).status, 200);
    assert.equal((await request('/api/admin/overview', sellerCookie)).status, 403);
    assert.equal((await request('/api/admin/users', sellerCookie)).status, 403);
    assert.equal((await request('/api/admin/audit-logs', sellerCookie)).status, 403);
    assert.equal((await fetch(`${baseUrl}/api/admin/audit-logs`)).status, 401);

    // Administrator: administration access, but not seller-owned workspace access.
    assert.equal((await request('/api/admin/overview', adminCookie)).status, 200);
    assert.equal((await request('/api/admin/users', adminCookie)).status, 200);
    assert.equal((await request('/api/admin/audit-logs', adminCookie)).status, 200);
    assert.equal((await request('/api/seller/orders', adminCookie)).status, 403);

    // A non-admin cannot change another account's activation state.
    assert.equal(
      (await request(`/api/admin/users/${customer.id}`, customerCookie, 'PATCH', { isActive: false })).status,
      403,
    );
    assert.equal(
      (await request(`/api/admin/users/${customer.id}`, sellerCookie, 'PATCH', { isActive: false })).status,
      403,
    );

    const deactivated = await request(`/api/admin/users/${customer.id}`, adminCookie, 'PATCH', { isActive: false });
    assert.equal(deactivated.status, 200, 'Administrator should be able to deactivate a customer.');
    assert.equal((await request('/api/auth/me', customerCookie)).status, 401, "Deactivation should revoke the user's active sessions.");
    const auditResponse = await request('/api/admin/audit-logs?entityType=USER', adminCookie);
    assert.equal(auditResponse.status, 200, 'Administrator should be able to inspect audit events.');
    const auditPayload = await auditResponse.json() as { events: Array<{ actorId: string; action: string; entityId: string }> };
    assert.ok(auditPayload.events.some(event => event.actorId === admin.id && event.action === 'USER_DEACTIVATED' && event.entityId === customer.id), 'User deactivation must be recorded in the audit log.');
    const filteredAudit = await request('/api/admin/audit-logs?entityType=USER&action=USER_DEACTIVATED&page=1', adminCookie);
    assert.equal(filteredAudit.status, 200);
    const filteredPayload = await filteredAudit.json() as { events: Array<{ action: string; entityType: string }>; pagination: { page: number; pageSize: number; total: number } };
    assert.ok(filteredPayload.events.length > 0 && filteredPayload.events.every(event => event.action === 'USER_DEACTIVATED' && event.entityType === 'USER'), 'Audit filters must be applied together.');
    assert.equal(filteredPayload.pagination.page, 1);
    assert.equal(filteredPayload.pagination.pageSize, 50);
    assert.ok(filteredPayload.pagination.total >= filteredPayload.events.length);
    assert.equal(filteredAudit.headers.get('cache-control'), 'private, no-store, max-age=0');

    console.log('Role and seller resource-ownership integration tests passed (CUSTOMER, SELLER, ADMIN, cross-seller product isolation).');
  } finally {
    server.kill('SIGTERM');
    await prisma.user.deleteMany({ where: { email: { in: Object.values(accounts) } } });
    await prisma.category.deleteMany({ where: { slug: testCategorySlug } });
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
  server.kill('SIGTERM');
  void prisma.user.deleteMany({ where: { email: { in: Object.values(accounts) } } })
    .then(() => prisma.category.deleteMany({ where: { slug: `ci-role-test-${suffix}` } }))
    .finally(() => prisma.$disconnect());
});
