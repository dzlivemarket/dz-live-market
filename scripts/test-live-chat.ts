import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma';

const port = 3191;
const baseUrl = `http://127.0.0.1:${port}`;
const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const password = 'CI-Live-Chat-Password-2026!';
const emails = {
  owner: `ci-chat-owner-${suffix}@example.test`,
  viewer: `ci-chat-viewer-${suffix}@example.test`,
  secondViewer: `ci-chat-second-${suffix}@example.test`,
  moderator: `ci-chat-moderator-${suffix}@example.test`,
};
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
  env: {
    ...process.env,
    NODE_ENV: 'production',
    SESSION_SECRET: process.env.SESSION_SECRET || 'ci-session-secret-at-least-32-characters-long',
    LIVEKIT_URL: '',
    LIVEKIT_API_KEY: '',
    LIVEKIT_API_SECRET: '',
  },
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

  let ownerId: string | undefined;
  let viewerId: string | undefined;
  let secondViewerId: string | undefined;
  let moderatorId: string | undefined;
  let sellerId: string | undefined;
  let streamId: string | undefined;

  try {
    const owner = await prisma.user.create({
      data: {
        email: emails.owner, fullName: 'CI Chat Owner', passwordHash,
        emailVerifiedAt: new Date(), role: 'SELLER',
        seller: { create: {
          shopNameFr: 'CI Chat Shop', wilayaCode: location.code,
          municipalityCode, status: 'APPROVED',
        } },
      },
      select: { id: true, seller: { select: { id: true } } },
    });
    ownerId = owner.id;
    sellerId = owner.seller!.id;
    const viewer = await prisma.user.create({
      data: { email: emails.viewer, fullName: 'CI Chat Viewer', passwordHash, emailVerifiedAt: new Date() },
      select: { id: true },
    });
    viewerId = viewer.id;
    const secondViewer = await prisma.user.create({
      data: { email: emails.secondViewer, fullName: 'CI Chat Second Viewer', passwordHash, emailVerifiedAt: new Date() },
      select: { id: true },
    });
    secondViewerId = secondViewer.id;
    const moderator = await prisma.user.create({
      data: { email: emails.moderator, fullName: 'CI Chat Moderator', passwordHash, emailVerifiedAt: new Date(), role: 'MODERATOR' },
      select: { id: true },
    });
    moderatorId = moderator.id;

    const stream = await prisma.liveStream.create({
      data: {
        sellerId: sellerId!, titleFr: 'CI Live Chat Stream',
        status: 'LIVE', providerRoomId: `ci-chat-${suffix}`, startedAt: new Date(),
      },
      select: { id: true },
    });
    streamId = stream.id;

    await waitForServer();
    const initialStatus = await api(`/api/streams/${streamId}/status`, await login(emails.viewer));
    assert.equal(initialStatus.status, 200);
    assert.equal((await initialStatus.json() as { status: string }).status, 'LIVE');
    const publicLiveList = await fetch(`${baseUrl}/api/streams`, { cache: 'no-store' });
    assert.equal(publicLiveList.status, 200);
    const publicLivePayload = await publicLiveList.json() as { streams: Array<{ id: string }> };
    assert.ok(publicLivePayload.streams.some(item => item.id === streamId), 'Active approved seller stream must appear in the live directory.');

    const [ownerCookie, viewerCookie, secondViewerCookie, moderatorCookie] = await Promise.all([
      login(emails.owner), login(emails.viewer), login(emails.secondViewer), login(emails.moderator),
    ]);
    const messagePath = `/api/streams/${streamId}/messages`;

    // Sender identity comes from the authenticated session, never request JSON.
    const spoofed = await api(messagePath, viewerCookie, 'POST', {
      body: 'spoof attempt', userId: ownerId, sender: 'Platform Admin',
    });
    assert.equal(spoofed.status, 400, 'Strict chat input must reject client-supplied identity fields.');
    const anonymous = await fetch(`${baseUrl}${messagePath}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: 'anonymous message' }),
    });
    assert.equal(anonymous.status, 401);

    // Six messages in the rolling ten-second window are accepted; the seventh is blocked.
    const accepted: string[] = [];
    for (let index = 0; index < 6; index++) {
      const response = await api(messagePath, viewerCookie, 'POST', { body: `rate-limit-${index}` });
      assert.equal(response.status, 201, `Message ${index + 1} should be accepted.`);
      const payload = await response.json() as { message: { id: string; sender: string; isMine: boolean } };
      assert.equal(payload.message.sender, 'CI Chat Viewer');
      assert.equal(payload.message.isMine, true);
      accepted.push(payload.message.id);
    }
    const seventh = await api(messagePath, viewerCookie, 'POST', { body: 'seventh message' });
    assert.equal(seventh.status, 429);
    assert.equal((await seventh.json() as { error: string }).error, 'CHAT_RATE_LIMITED');

    // A second user can chat independently; missing LiveKit credentials must not
    // discard a message already committed to PostgreSQL.
    const fallback = await api(messagePath, secondViewerCookie, 'POST', { body: 'database fallback message' });
    assert.equal(fallback.status, 201);
    const fallbackPayload = await fallback.json() as { message: { id: string; sender: string } };
    assert.equal(fallbackPayload.message.sender, 'CI Chat Second Viewer');
    assert.ok(await prisma.chatMessage.findUnique({ where: { id: fallbackPayload.message.id } }));

    // Concurrent sends must never create more than six messages for one user.
    const concurrent = await Promise.all(Array.from({ length: 8 }, (_, index) =>
      api(messagePath, secondViewerCookie, 'POST', { body: `concurrent-${index}` }),
    ));
    assert.ok(concurrent.every(response => [201, 409, 429].includes(response.status)));
    const concurrentCount = await prisma.chatMessage.count({
      where: { streamId: streamId!, userId: secondViewerId!, body: { startsWith: 'concurrent-' } },
    });
    assert.ok(concurrentCount <= 5, 'Prior fallback message plus concurrent messages must respect the six-message cap.');
    assert.ok(concurrent.some(response => response.status === 429 || response.status === 409),
      'Concurrent burst should be rate-limited or return a retryable serialization conflict.');

    // Reports: a user cannot report their own message; duplicate reports are rejected.
    const ownReport = await api(`/api/streams/${streamId}/messages/${accepted[0]}/report`, viewerCookie, 'POST', { reason: 'Own message' });
    assert.equal(ownReport.status, 404);
    const report = await api(`/api/streams/${streamId}/messages/${fallbackPayload.message.id}/report`, viewerCookie, 'POST', { reason: 'Inappropriate content' });
    assert.equal(report.status, 201);
    const reportPayload = await report.json() as { success: boolean };
    assert.equal(reportPayload.success, true);
    const duplicateReport = await api(`/api/streams/${streamId}/messages/${fallbackPayload.message.id}/report`, viewerCookie, 'POST', { reason: 'Duplicate report' });
    assert.equal(duplicateReport.status, 409);

    // Only the stream owner or moderator may hide a message.
    const forbiddenHide = await api(`/api/streams/${streamId}/messages/${accepted[0]}`, viewerCookie, 'PATCH', { isHidden: true });
    assert.equal(forbiddenHide.status, 403);
    const ownerHide = await api(`/api/streams/${streamId}/messages/${accepted[0]}`, ownerCookie, 'PATCH', { isHidden: true });
    assert.equal(ownerHide.status, 200);
    assert.equal((await prisma.chatMessage.findUniqueOrThrow({ where: { id: accepted[0] }, select: { isHidden: true } })).isHidden, true);
    const history = await api(messagePath, viewerCookie);
    assert.equal(history.status, 200);
    const historyPayload = await history.json() as { messages: Array<{ id: string }> };
    assert.ok(!historyPayload.messages.some(message => message.id === accepted[0]), 'Hidden messages must not appear in history.');

    // Moderation through the report queue hides the reported message transactionally.
    const reportRow = await prisma.chatMessageReport.findFirstOrThrow({
      where: { messageId: fallbackPayload.message.id, reporterId: viewerId },
      select: { id: true },
    });
    const customerModeration = await api(`/api/admin/chat-reports/${reportRow.id}`, viewerCookie, 'PATCH', { status: 'REVIEWED', hideMessage: true });
    assert.equal(customerModeration.status, 403);
    const moderation = await api(`/api/admin/chat-reports/${reportRow.id}`, moderatorCookie, 'PATCH', { status: 'REVIEWED', hideMessage: true });
    assert.equal(moderation.status, 200);
    assert.equal((await prisma.chatMessage.findUniqueOrThrow({ where: { id: fallbackPayload.message.id }, select: { isHidden: true } })).isHidden, true);

    // A stream that has ended rejects both new sends and history access.
    await prisma.liveStream.update({ where: { id: streamId }, data: { status: 'ENDED', endedAt: new Date() } });
    const afterEnd = await api(messagePath, viewerCookie, 'POST', { body: 'too late' });
    assert.equal(afterEnd.status, 404);
    const historyAfterEnd = await api(messagePath, viewerCookie);
    assert.equal(historyAfterEnd.status, 404);
    const endedStatus = await api(`/api/streams/${streamId}/status`, viewerCookie);
    assert.equal(endedStatus.status, 200);
    assert.equal((await endedStatus.json() as { status: string }).status, 'ENDED');
    const publicListAfterEnd = await fetch(`${baseUrl}/api/streams`, { cache: 'no-store' });
    assert.equal(publicListAfterEnd.status, 200);
    const endedPublicPayload = await publicListAfterEnd.json() as { streams: Array<{ id: string }> };
    assert.ok(!endedPublicPayload.streams.some(item => item.id === streamId), 'Ended stream must disappear from the public live directory.');

    console.log('Live chat and stream lifecycle integration tests passed: authentication, spoof rejection, per-user rate limit, concurrent sends, DB fallback, reports, moderation, status and public listing after stream end.');
  } finally {
    server.kill('SIGTERM');
    if (streamId) await prisma.liveStream.deleteMany({ where: { id: streamId } });
    const ids = [ownerId, viewerId, secondViewerId, moderatorId].filter((id): id is string => Boolean(id));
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
