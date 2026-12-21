import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { prisma } from '../src/lib/prisma';
import { consumeAuthAttempt } from '../src/lib/auth-rate-limit';

async function main() {
  const suffix = randomUUID();
  const email = `auth-rate-limit-${suffix}@example.test`;
  const independentEmail = `auth-rate-limit-independent-${suffix}@example.test`;
  const keys = [email, independentEmail].map(value =>
    createHash('sha256').update(`email:${value.trim().toLowerCase()}`).digest('hex'),
  );
  const sharedIp = '203.0.113.44';
  const separateIp = '203.0.113.45';
  const ipKey = createHash('sha256').update(`ip:${sharedIp}`).digest('hex');
  const separateIpKey = createHash('sha256').update(`ip:${separateIp}`).digest('hex');
  const testKeys = [...keys, ipKey, separateIpKey];

  try {
    for (let attempt = 1; attempt <= 8; attempt += 1) {
      const result = await consumeAuthAttempt(email);
      if (result.limited) {
        throw new Error(`Attempt ${attempt} was blocked before the configured limit.`);
      }
    }

    const ninthAttempt = await consumeAuthAttempt(email);
    if (!ninthAttempt.limited || ninthAttempt.retryAfterSeconds <= 0) {
      throw new Error('The ninth attempt was not rate-limited with a valid Retry-After period.');
    }

    const independent = await consumeAuthAttempt(independentEmail);
    if (independent.limited) {
      throw new Error('A separate email identifier was incorrectly rate-limited.');
    }

    process.env.AUTH_RATE_LIMIT_TRUST_PROXY = 'true';
    process.env.AUTH_RATE_LIMIT_IP_HEADER = 'cf-connecting-ip';
    for (let attempt = 1; attempt <= 40; attempt += 1) {
      const attemptEmail = `ip-test-${suffix}-${attempt}@example.test`;
      testKeys.push(createHash('sha256').update(`email:${attemptEmail}`).digest('hex'));
      const request = new Request('https://example.test/api/auth/login', {
        headers: { 'cf-connecting-ip': sharedIp },
      });
      const result = await consumeAuthAttempt(attemptEmail, request);
      if (result.limited) throw new Error(`Trusted IP was blocked too early at attempt ${attempt}.`);
    }
    const blockedEmail = `ip-test-final-${suffix}@example.test`;
    testKeys.push(createHash('sha256').update(`email:${blockedEmail}`).digest('hex'));
    const blockedRequest = new Request('https://example.test/api/auth/login', {
      headers: { 'cf-connecting-ip': sharedIp },
    });
    const blockedIp = await consumeAuthAttempt(blockedEmail, blockedRequest);
    if (!blockedIp.limited || blockedIp.retryAfterSeconds <= 0) {
      throw new Error('The 41st request from the same trusted IP was not rate-limited.');
    }

    const separateEmail = `ip-test-separate-${suffix}@example.test`;
    testKeys.push(createHash('sha256').update(`email:${separateEmail}`).digest('hex'));
    const separateRequest = new Request('https://example.test/api/auth/login', {
      headers: { 'cf-connecting-ip': separateIp },
    });
    const separateAddress = await consumeAuthAttempt(separateEmail, separateRequest);
    if (separateAddress.limited) throw new Error('A different trusted IP was incorrectly rate-limited.');

    process.env.AUTH_RATE_LIMIT_TRUST_PROXY = 'false';
    const untrustedEmail = `ip-test-untrusted-${suffix}@example.test`;
    testKeys.push(createHash('sha256').update(`email:${untrustedEmail}`).digest('hex'));
    const untrustedHeader = new Request('https://example.test/api/auth/login', {
      headers: { 'cf-connecting-ip': sharedIp },
    });
    const ignoredHeader = await consumeAuthAttempt(untrustedEmail, untrustedHeader);
    if (ignoredHeader.limited) throw new Error('IP headers must be ignored unless the trusted proxy switch is enabled.');

    process.env.AUTH_RATE_LIMIT_TRUST_PROXY = 'true';
    const missingTrustedHeader = new Request('https://example.test/api/auth/login');
    await assert.rejects(
      () => consumeAuthAttempt(`ip-test-missing-${suffix}@example.test`, missingTrustedHeader),
      /TRUSTED_CLIENT_IP_UNAVAILABLE/,
      'Enabled IP limiting must fail closed if the trusted proxy header is missing.',
    );
    const invalidTrustedHeader = new Request('https://example.test/api/auth/login', {
      headers: { 'cf-connecting-ip': 'attacker-value, 203.0.113.44' },
    });
    await assert.rejects(
      () => consumeAuthAttempt(`ip-test-invalid-${suffix}@example.test`, invalidTrustedHeader),
      /TRUSTED_CLIENT_IP_UNAVAILABLE/,
      'Forwarded IP chains must not be accepted as a single trusted client address.',
    );

    console.log('Email and trusted-proxy IP authentication rate-limit integration tests passed.');
  } finally {
    await prisma.authRateLimit.deleteMany({ where: { key: { in: testKeys } } });
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
