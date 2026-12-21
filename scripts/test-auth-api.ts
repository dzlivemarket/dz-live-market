import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const port = 3187;
const baseUrl = `http://127.0.0.1:${port}`;
const email = `ci-api-${Date.now()}-${Math.random().toString(36).slice(2)}@example.test`;
const password = 'CI-Test-Password-2026!';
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
    if (server.exitCode !== null) {
      throw new Error(`Next.js server exited early.\n${serverOutput}`);
    }
    try {
      const response = await fetch(`${baseUrl}/api/auth/me`);
      if (response.status === 401) return;
    } catch {
      // The production server is still starting.
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`Next.js server did not become ready.\n${serverOutput}`);
}

function sessionCookie(response: Response) {
  const setCookies = response.headers.getSetCookie();
  const value = setCookies.find(cookie => cookie.startsWith('dzlm_session='));
  assert.ok(value, 'Expected the API to issue the httpOnly session cookie.');
  return value.split(';', 1)[0];
}

async function jsonRequest(path: string, method = 'GET', body?: unknown, cookie?: string) {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function main() {
  await waitForServer();

  const registration = await jsonRequest('/api/auth/register', 'POST', {
    fullName: 'CI API Test',
    email,
    password,
    preferredLocale: 'fr',
  });
  assert.equal(registration.status, 201, 'Registration should create a customer.');
  const registered = await registration.json() as { user: { role?: string; email: string } };
  assert.equal(registered.user.email, email);
  assert.equal(registered.user.role, undefined, 'Public registration response must not expose internal role fields.');
  const registrationCookie = sessionCookie(registration);

  const currentAfterRegister = await jsonRequest('/api/auth/me', 'GET', undefined, registrationCookie);
  assert.equal(currentAfterRegister.status, 200, 'Registration should establish a session.');

  const duplicate = await jsonRequest('/api/auth/register', 'POST', {
    fullName: 'CI API Test',
    email,
    password,
    preferredLocale: 'fr',
  });
  assert.equal(duplicate.status, 409, 'Duplicate registration should be rejected.');

  const invalid = await jsonRequest('/api/auth/register', 'POST', {
    fullName: 'x',
    email: 'not-an-email',
    password: 'short',
  });
  assert.equal(invalid.status, 400, 'Invalid registration input should be rejected.');

  const loggedOut = await jsonRequest('/api/auth/logout', 'POST', undefined, registrationCookie);
  assert.equal(loggedOut.status, 200, 'Logout should succeed.');
  const afterLogout = await jsonRequest('/api/auth/me', 'GET', undefined, 'dzlm_session=');
  assert.equal(afterLogout.status, 401, 'The cleared session cookie must not authenticate.');
  const replayedAfterLogout = await jsonRequest('/api/auth/me', 'GET', undefined, registrationCookie);
  assert.equal(replayedAfterLogout.status, 401, 'A copied session token must be rejected after server-side revocation.');

  const wrongPassword = await jsonRequest('/api/auth/login', 'POST', {
    email,
    password: 'incorrect-password',
  });
  assert.equal(wrongPassword.status, 401, 'Invalid credentials should be rejected.');

  const login = await jsonRequest('/api/auth/login', 'POST', { email, password });
  assert.equal(login.status, 200, 'Valid credentials should authenticate.');
  const loginCookie = sessionCookie(login);

  const current = await jsonRequest('/api/auth/me', 'GET', undefined, loginCookie);
  assert.equal(current.status, 200, 'The login cookie should authenticate the user.');

  const orders = await jsonRequest('/api/orders', 'GET', undefined, loginCookie);
  assert.equal(orders.status, 200, 'An authenticated customer should be able to read their orders.');
  const orderPayload = await orders.json() as { orders: unknown[] };
  assert.ok(Array.isArray(orderPayload.orders), 'Orders endpoint should return an array.');

  const finalLogout = await jsonRequest('/api/auth/logout', 'POST', undefined, loginCookie);
  assert.equal(finalLogout.status, 200);
  const unauthenticatedOrders = await jsonRequest('/api/orders');
  assert.equal(unauthenticatedOrders.status, 401, 'Orders must remain private without a session.');

  console.log('Authentication API integration tests passed.');
}

main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    server.kill('SIGTERM');
  });
