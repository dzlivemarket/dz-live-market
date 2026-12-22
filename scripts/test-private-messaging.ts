import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma';

const port = 3192;
const baseUrl = `http://127.0.0.1:${port}`;
const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const password = 'CI-Private-Messaging-Password-2026!';
const emails = {
  customer: `ci-dm-customer-${suffix}@example.test`,
  seller: `ci-dm-seller-${suffix}@example.test`,
  outsider: `ci-dm-outsider-${suffix}@example.test`,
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
    if (server.exitCode !== null) throw new Error(`Next server exited early.\\n${output}`);
    try { if ((await fetch(`${baseUrl}/api/auth/me`)).status === 401) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`Next server did not become ready.\\n${output}`);
}
function cookie(response: Response) {
  const value = response.headers.getSetCookie().find(item => item.startsWith('dzlm_session='));
  assert.ok(value, 'Expected authenticated session cookie.');
  return value.split(';', 1)[0];
}
async function api(path: string, session: string, method = 'GET', body?: unknown) {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: { Cookie: session, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
async function login(email: string) {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(response.status, 200, `Login failed for ${email}.`);
  return cookie(response);
}

async function main() {
  const passwordHash = await bcrypt.hash(password, 10);
  const location = await prisma.wilaya.findFirst({
    select: { code: true, municipalities: { take: 1, select: { code: true } } },
  });
  assert.ok(location?.municipalities[0], 'Geography seed is required.');
  const municipalityCode = location.municipalities[0].code;

  let customerId: string | undefined;
  let sellerUserId: string | undefined;
  let outsiderId: string | undefined;
  let sellerId: string | undefined;
  let addressId: string | undefined;
  let orderId: string | undefined;

  try {
    const customer = await prisma.user.create({
      data: { email: emails.customer, fullName: 'CI DM Customer', passwordHash, emailVerifiedAt: new Date() },
      select: { id: true },
    });
    customerId = customer.id;
    const sellerUser = await prisma.user.create({
      data: {
        email: emails.seller, fullName: 'CI DM Seller', passwordHash, emailVerifiedAt: new Date(), role: 'SELLER',
        seller: { create: {
          shopNameFr: 'CI DM Shop', shopNameAr: 'متجر الاختبار',
          wilayaCode: location.code, municipalityCode, status: 'APPROVED',
        } },
      },
      select: { id: true, seller: { select: { id: true } } },
    });
    sellerUserId = sellerUser.id;
    sellerId = sellerUser.seller!.id;
    const outsider = await prisma.user.create({
      data: { email: emails.outsider, fullName: 'CI DM Outsider', passwordHash, emailVerifiedAt: new Date() },
      select: { id: true },
    });
    outsiderId = outsider.id;

    const address = await prisma.address.create({
      data: {
        userId: customerId, fullName: 'CI DM Customer', phone: '0550000000',
        street: 'Test private message address', municipalityCode,
      },
      select: { id: true },
    });
    addressId = address.id;
    const order = await prisma.order.create({
      data: {
        orderNumber: `CI-DM-${suffix}`, customerId, sellerId, addressId,
        shippingNameSnapshot: 'CI DM Customer', shippingPhoneSnapshot: '0550000000',
        shippingStreetSnapshot: 'Test private message address',
        shippingMunicipalitySnapshot: 'Test Municipality', shippingWilayaSnapshot: 'Test Wilaya',
        status: 'PENDING', paymentMethod: 'CASH_ON_DELIVERY', paymentStatus: 'UNPAID',
        subtotalDzd: '1000.00', deliveryDzd: '200.00', totalDzd: '1200.00',
      },
      select: { id: true, orderNumber: true },
    });
    orderId = order.id;

    await waitForServer();
    const [customerCookie, sellerCookie, outsiderCookie] = await Promise.all([
      login(emails.customer), login(emails.seller), login(emails.outsider),
    ]);
    const inboxPath = '/api/messages';
    assert.equal((await fetch(`${baseUrl}${inboxPath}`)).status, 401);
    assert.equal((await api(inboxPath, outsiderCookie, 'POST', { orderId, body: 'I am not part of this order' })).status, 403);

    const started = await api(inboxPath, customerCookie, 'POST', { orderId, body: 'Hello, I have a question about my order.' });
    const startedBody = await started.text();
    assert.equal(started.status, 201, `Starting private conversation failed: HTTP ${started.status}; response=${startedBody}; server=${output}`);
    const startedPayload = JSON.parse(startedBody) as { conversationId: string; message: { body: string } };
    assert.equal(startedPayload.message.body, 'Hello, I have a question about my order.');

    // The other authorized party joins the same order-scoped conversation.
    const sellerReply = await api(inboxPath, sellerCookie, 'POST', { orderId, body: 'Of course, how can I help?' });
    assert.equal(sellerReply.status, 201);
    const sellerPayload = await sellerReply.json() as { conversationId: string };
    assert.equal(sellerPayload.conversationId, startedPayload.conversationId);

    const customerNotifications = await api('/api/notifications', customerCookie);
    assert.equal(customerNotifications.status, 200);
    const customerNotificationPayload = await customerNotifications.json() as { notifications: Array<{ type: string; href: string }> };
    assert.ok(customerNotificationPayload.notifications.some(item =>
      item.type === 'DIRECT_MESSAGE' && item.href === `/messages?conversationId=${startedPayload.conversationId}`,
    ), 'Incoming private message must create a notification for the recipient.');

    const customerInbox = await api(inboxPath, customerCookie);
    assert.equal(customerInbox.status, 200);
    const customerInboxPayload = await customerInbox.json() as { conversations: Array<{ id: string; unreadCount: number; orderNumber: string }> };
    assert.equal(customerInboxPayload.conversations.length, 1);
    assert.equal(customerInboxPayload.conversations[0].id, startedPayload.conversationId);
    assert.equal(customerInboxPayload.conversations[0].unreadCount, 1);
    assert.equal(customerInboxPayload.conversations[0].orderNumber, order.orderNumber);

    const outsiderRead = await api(`${inboxPath}/${startedPayload.conversationId}`, outsiderCookie);
    assert.equal(outsiderRead.status, 404);
    const outsiderSend = await api(`${inboxPath}/${startedPayload.conversationId}`, outsiderCookie, 'POST', { body: 'Unauthorized' });
    assert.equal(outsiderSend.status, 404);

    const history = await api(`${inboxPath}/${startedPayload.conversationId}`, customerCookie);
    assert.equal(history.status, 200);
    const historyPayload = await history.json() as { messages: Array<{ body: string; isMine: boolean }> };
    assert.equal(historyPayload.messages.length, 2);
    assert.equal(historyPayload.messages[0].isMine, true);
    assert.equal(historyPayload.messages[1].isMine, false);

    const markedRead = await api(`${inboxPath}/${startedPayload.conversationId}`, customerCookie, 'PATCH', { markRead: true });
    assert.equal(markedRead.status, 200);
    assert.equal((await markedRead.json() as { updated: number }).updated, 1);
    const sellerInbox = await api(inboxPath, sellerCookie);
    const sellerInboxPayload = await sellerInbox.json() as { conversations: Array<{ unreadCount: number }> };
    assert.equal(sellerInboxPayload.conversations[0].unreadCount, 1);

    const empty = await api(`${inboxPath}/${startedPayload.conversationId}`, sellerCookie, 'POST', { body: '   ' });
    assert.equal(empty.status, 400);
    const tooLong = await api(`${inboxPath}/${startedPayload.conversationId}`, sellerCookie, 'POST', { body: 'x'.repeat(2001) });
    assert.equal(tooLong.status, 400);

    // Ten messages per sender per rolling ten seconds; the next send is rejected.
    for (let index = 0; index < 9; index++) {
      const response = await api(`${inboxPath}/${startedPayload.conversationId}`, customerCookie, 'POST', { body: `rate-limit-${index}` });
      assert.equal(response.status, 201);
    }
    const limited = await api(`${inboxPath}/${startedPayload.conversationId}`, customerCookie, 'POST', { body: 'eleventh message' });
    assert.equal(limited.status, 429);

    console.log('Private messaging integration tests passed: order-bound participants, outsider denial, shared conversation, history, unread/read state, validation and rate limiting.');
  } finally {
    server.kill('SIGTERM');
    if (orderId) await prisma.order.deleteMany({ where: { id: orderId } });
    if (addressId) await prisma.address.deleteMany({ where: { id: addressId } });
    const ids = [customerId, sellerUserId, outsiderId].filter((id): id is string => Boolean(id));
    if (ids.length) await prisma.user.deleteMany({ where: { id: { in: ids } } });
    if (sellerId) await prisma.seller.deleteMany({ where: { id: sellerId } });
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
  server.kill('SIGTERM');
  void prisma.$disconnect();
});
