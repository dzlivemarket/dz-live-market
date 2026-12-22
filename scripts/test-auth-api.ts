import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';

const port = 3187;
const baseUrl = `http://127.0.0.1:${port}`;
const email = `ci-api-${Date.now()}-${Math.random().toString(36).slice(2)}@example.test`;
const password = 'CI-Test-Password-2026!';
const smtpMessages: string[] = [];
const smtpServer = net.createServer(socket => {
  let buffer = '';
  let inData = false;
  let authStep = 0;
  socket.write('220 localhost ESMTP\r\n');
  socket.on('data', chunk => {
    buffer += chunk.toString('utf8');
    while (true) {
      if (inData) {
        const end = buffer.indexOf('\r\n.\r\n');
        if (end < 0) break;
        smtpMessages.push(buffer.slice(0, end));
        buffer = buffer.slice(end + 5);
        inData = false;
        socket.write('250 2.0.0 queued\r\n');
        continue;
      }
      const end = buffer.indexOf('\r\n');
      if (end < 0) break;
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const command = line.toUpperCase();
      if (command.startsWith('EHLO') || command.startsWith('HELO')) socket.write('250-localhost\r\n250-AUTH LOGIN PLAIN\r\n250 OK\r\n');
      else if (command.startsWith('AUTH LOGIN')) { authStep = 1; socket.write('334 VXNlcm5hbWU6\r\n'); }
      else if (command.startsWith('AUTH PLAIN')) socket.write('235 2.7.0 authenticated\r\n');
      else if (authStep === 1) { authStep = 2; socket.write('334 UGFzc3dvcmQ6\r\n'); }
      else if (authStep === 2) { authStep = 0; socket.write('235 2.7.0 authenticated\r\n'); }
      else if (command.startsWith('MAIL FROM') || command.startsWith('RCPT TO')) socket.write('250 2.1.0 OK\r\n');
      else if (command === 'DATA') { inData = true; socket.write('354 End data with <CR><LF>.<CR><LF>\r\n'); }
      else if (command === 'RSET') socket.write('250 2.0.0 reset\r\n');
      else if (command === 'QUIT') { socket.write('221 2.0.0 bye\r\n'); socket.end(); }
      else socket.write('250 2.0.0 OK\r\n');
    }
  });
});

const server = spawn(
  process.execPath,
  ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)],
  {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      SESSION_SECRET: process.env.SESSION_SECRET || 'ci-session-secret-at-least-32-characters-long',
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: '3625',
      SMTP_SECURE: 'false',
      SMTP_USER: 'ci-user',
      SMTP_PASSWORD: 'ci-password',
      SMTP_FROM: 'DZ LIVE MARKET <no-reply@example.test>',
      NEXT_PUBLIC_APP_URL: baseUrl,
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
  await new Promise<void>(resolve => smtpServer.listen(3625, '127.0.0.1', resolve));
  await waitForServer();

  const securityHeaders = await jsonRequest('/api/auth/me');
  assert.equal(securityHeaders.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(securityHeaders.headers.get('x-frame-options'), 'DENY');
  assert.equal(securityHeaders.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal(securityHeaders.headers.get('permissions-policy'), 'camera=(self), microphone=(self), geolocation=()');
  assert.match(securityHeaders.headers.get('strict-transport-security') || '', /max-age=31536000/);
  assert.equal(securityHeaders.headers.get('x-powered-by'), null);

  const registration = await jsonRequest('/api/auth/register', 'POST', {
    fullName: 'CI API Test', email, password, preferredLocale: 'fr',
  });
  assert.equal(registration.status, 201, 'Registration should create an unverified customer.');
  const registered = await registration.json() as { user: { email: string }; verificationRequired: boolean };
  assert.equal(registered.user.email, email);
  assert.equal(registered.verificationRequired, true);

  const unverifiedLogin = await jsonRequest('/api/auth/login', 'POST', { email, password });
  assert.equal(unverifiedLogin.status, 403, 'Unverified accounts must not sign in.');

  // Nodemailer may use quoted-printable transfer encoding for MIME text/HTML parts.
  // Decode soft line breaks and encoded equals signs before extracting the absolute URL.
  const verificationMessage = (smtpMessages.at(-1) || '')
    .replace(/=\r?\n/g, '')
    .replace(/=3D/gi, '=');
  const verificationLink = verificationMessage
    .match(/https?:\/\/[^\s<>"']+/g)
    ?.map(value => value.replace(/[),.;]+$/, ''))
    .find(value => {
      try { return new URL(value).pathname.endsWith('/verify-email'); } catch { return false; }
    });
  const verificationUrl = verificationLink ? new URL(verificationLink) : null;
  const verificationToken = verificationUrl?.searchParams.get('token');
  assert.ok(verificationToken, 'Registration should deliver a verification link containing a token.');
  const verified = await jsonRequest('/api/auth/verify-email', 'POST', { token: verificationToken });
  if (verified.status !== 200) {
    const responseBody = await verified.clone().text();
    if (verificationUrl) verificationUrl.searchParams.set('token', '[redacted]');
    throw new Error(`Valid email verification failed with HTTP ${verified.status}: ${responseBody}. Captured verification link: ${verificationUrl?.toString() || 'not found'}`);
  }
  const registrationCookie = sessionCookie(verified);
  const currentAfterVerify = await jsonRequest('/api/auth/me', 'GET', undefined, registrationCookie);
  assert.equal(currentAfterVerify.status, 200);

  const replayedVerification = await jsonRequest('/api/auth/verify-email', 'POST', { token: verificationToken });
  assert.equal(replayedVerification.status, 400, 'Verification tokens must be single-use.');

  const duplicate = await jsonRequest('/api/auth/register', 'POST', {
    fullName: 'CI API Test', email, password, preferredLocale: 'fr',
  });
  assert.equal(duplicate.status, 409);
  const invalid = await jsonRequest('/api/auth/register', 'POST', {
    fullName: 'x', email: 'not-an-email', password: 'short',
  });
  assert.equal(invalid.status, 400);

  const loggedOut = await jsonRequest('/api/auth/logout', 'POST', undefined, registrationCookie);
  assert.equal(loggedOut.status, 200);
  const replayedAfterLogout = await jsonRequest('/api/auth/me', 'GET', undefined, registrationCookie);
  assert.equal(replayedAfterLogout.status, 401);

  const wrongPassword = await jsonRequest('/api/auth/login', 'POST', { email, password: 'incorrect-password' });
  assert.equal(wrongPassword.status, 401);
  const login = await jsonRequest('/api/auth/login', 'POST', { email, password });
  assert.equal(login.status, 200);
  const loginCookie = sessionCookie(login);

  const resetRequest = await jsonRequest('/api/auth/password/forgot', 'POST', { email });
  assert.equal(resetRequest.status, 202);
  const resetMessage = (smtpMessages.at(-1) || '')
    .replace(/=\r?\n/g, '')
    .replace(/=3D/gi, '=');
  const resetToken = resetMessage.match(/reset-password\?token=([A-Za-z0-9_-]+)/)?.[1];
  assert.ok(resetToken, 'Password reset should deliver a one-time link.');

  const reset = await jsonRequest('/api/auth/password/reset', 'POST', {
    token: resetToken, password: 'CI-New-Password-2026!',
  });
  assert.equal(reset.status, 200);
  const replayedReset = await jsonRequest('/api/auth/password/reset', 'POST', {
    token: resetToken, password: 'CI-Another-Password-2026!',
  });
  assert.equal(replayedReset.status, 400);

  const revokedSession = await jsonRequest('/api/auth/me', 'GET', undefined, loginCookie);
  assert.equal(revokedSession.status, 401, 'Password reset must revoke all existing sessions.');
  const oldPassword = await jsonRequest('/api/auth/login', 'POST', { email, password });
  assert.equal(oldPassword.status, 401);
  const newLogin = await jsonRequest('/api/auth/login', 'POST', { email, password: 'CI-New-Password-2026!' });
  assert.equal(newLogin.status, 200);
  const newCookie = sessionCookie(newLogin);

  const orders = await jsonRequest('/api/orders', 'GET', undefined, newCookie);
  assert.equal(orders.status, 200);
  const orderPayload = await orders.json() as { orders: unknown[] };
  assert.ok(Array.isArray(orderPayload.orders));

  const finalLogout = await jsonRequest('/api/auth/logout', 'POST', undefined, newCookie);
  assert.equal(finalLogout.status, 200);
  const unauthenticatedOrders = await jsonRequest('/api/orders');
  assert.equal(unauthenticatedOrders.status, 401);

  console.log('Authentication, email verification and password recovery integration tests passed.');
}

main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    server.kill('SIGTERM');
    smtpServer.close();
  });
