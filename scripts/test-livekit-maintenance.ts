import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { prisma } from '../src/lib/prisma';

const port = 3190;
const baseUrl = `http://127.0.0.1:${port}`;
const cronSecret = 'ci-maintenance-secret-at-least-32-characters';
const roomName = `ci-cleanup-${Date.now()}-${Math.random().toString(36).slice(2)}`;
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
    await prisma.liveKitRoomCleanup.create({ data: { roomName } });
    await waitForServer();

    const unauthorized = await fetch(`${baseUrl}/api/internal/maintenance/livekit`, { method: 'POST' });
    assert.equal(unauthorized.status, 401, 'Maintenance endpoint must reject missing bearer secret');

    const authorizedWithoutProvider = await fetch(`${baseUrl}/api/internal/maintenance/livekit`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cronSecret}` },
    });
    assert.equal(authorizedWithoutProvider.status, 503, 'Maintenance worker must not run without LiveKit configuration');

    const queued = await prisma.liveKitRoomCleanup.findUniqueOrThrow({ where: { roomName } });
    assert.equal(queued.completedAt, null);
    assert.equal(queued.attempts, 0);

    console.log('Maintenance integration tests passed: bearer protection, provider configuration gate, and persistent cleanup queue.');
  } finally {
    server.kill('SIGTERM');
    await prisma.liveKitRoomCleanup.deleteMany({ where: { roomName } });
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
  server.kill('SIGTERM');
  void prisma.$disconnect();
});
