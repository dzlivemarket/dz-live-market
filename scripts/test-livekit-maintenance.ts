import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { prisma } from '../src/lib/prisma';

const port = 3190;
const baseUrl = `http://127.0.0.1:${port}`;
const cronSecret = 'ci-maintenance-secret-at-least-32-characters';
const unique = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const roomName = `ci-cleanup-${unique}`;
const testEmail = `ci-maintenance-${unique}@example.test`;
const testJti = `ci-maintenance-${unique}`;
const oldWebhookEventId = `ci-maintenance-${unique}`;
let testUserId: string | undefined;
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
  env: {
    ...process.env,
    NODE_ENV: 'production',
    CRON_SECRET: cronSecret,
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
    try {
      const response = await fetch(`${baseUrl}/api/internal/maintenance/livekit`, { method: 'POST' });
      if (response.status === 401) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`Next server did not become ready.\\n${output}`);
}

async function main() {
  try {
    const testUser = await prisma.user.create({
      data: { email: testEmail, fullName: 'CI Maintenance Test', passwordHash: 'not-a-login-password' },
      select: { id: true },
    });
    testUserId = testUser.id;
    await prisma.userSession.create({
      data: { jti: testJti, userId: testUser.id, expiresAt: new Date(Date.now() - 60_000) },
    });
    await prisma.liveKitWebhookEvent.create({
      data: {
        eventId: oldWebhookEventId,
        event: 'room_finished',
        processedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000),
      },
    });
    await prisma.liveKitRoomCleanup.create({ data: { roomName } });
    await waitForServer();

    const unauthorized = await fetch(`${baseUrl}/api/internal/maintenance/livekit`, { method: 'POST' });
    assert.equal(unauthorized.status, 401, 'Maintenance endpoint must reject missing bearer secret');

    const authorizedWithoutProvider = await fetch(`${baseUrl}/api/internal/maintenance/livekit`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cronSecret}` },
    });
    assert.equal(authorizedWithoutProvider.status, 503, 'Room cleanup must remain disabled without LiveKit configuration');
    const maintenanceResult = await authorizedWithoutProvider.json() as {
      expiredSessionsDeleted: number;
      webhookEventsDeleted: number;
    };
    assert.equal(maintenanceResult.expiredSessionsDeleted, 1, 'Expired sessions must be pruned even when LiveKit is unavailable.');
    assert.equal(maintenanceResult.webhookEventsDeleted, 1, 'Old webhook receipts must be pruned even when LiveKit is unavailable.');
    assert.equal(await prisma.userSession.count({ where: { jti: testJti } }), 0);
    assert.equal(await prisma.liveKitWebhookEvent.count({ where: { eventId: oldWebhookEventId } }), 0);

    const queued = await prisma.liveKitRoomCleanup.findUniqueOrThrow({ where: { roomName } });
    assert.equal(queued.completedAt, null);
    assert.equal(queued.attempts, 0);

    console.log('Maintenance integration tests passed: bearer protection, provider configuration gate, and persistent cleanup queue.');
  } finally {
    server.kill('SIGTERM');
    await prisma.liveKitRoomCleanup.deleteMany({ where: { roomName } });
    await prisma.userSession.deleteMany({ where: { jti: testJti } });
    await prisma.liveKitWebhookEvent.deleteMany({ where: { eventId: oldWebhookEventId } });
    if (testUserId) await prisma.user.deleteMany({ where: { id: testUserId } });
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
  server.kill('SIGTERM');
  void prisma.$disconnect();
});
