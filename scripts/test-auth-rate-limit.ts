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
      const request = new Request('https://example.test/api/auth/login', {
        headers: { 'cf-connecting-ip': sharedIp },
      });
      const result = await consumeAuthAttempt(`ip-test-${suffix}-${attempt}@example.test`, request);
      if (result.limited) throw new Error(`Trusted IP was blocked too early at attempt ${attempt}.`);
    }
    const blockedRequest = new Request('https://example.test/api/auth/login', {
      headers: { 'cf-connecting-ip': sharedIp },
    });
    const blockedIp = await consumeAuthAttempt(`ip-test-final-${suffix}@example.test`, blockedRequest);
    if (!blockedIp.limited || blockedIp.retryAfterSeconds <= 0) {
      throw new Error('The 41st request from the same trusted IP was not rate-limited.');
    }

    const separateRequest = new Request('https://example.test/api/auth/login', {
      headers: { 'cf-connecting-ip': separateIp },
    });
    const separateAddress = await consumeAuthAttempt(`ip-test-separate-${suffix}@example.test`, separateRequest);
    if (separateAddress.limited) throw new Error('A different trusted IP was incorrectly rate-limited.');

    process.env.AUTH_RATE_LIMIT_TRUST_PROXY = 'false';
    const untrustedHeader = new Request('https://example.test/api/auth/login', {
      headers: { 'cf-connecting-ip': sharedIp },
    });
    const ignoredHeader = await consumeAuthAttempt(`ip-test-untrusted-${suffix}@example.test`, untrustedHeader);
    if (ignoredHeader.limited) throw new Error('IP headers must be ignored unless the trusted proxy switch is enabled.');

    console.log('Email and trusted-proxy IP authentication rate-limit integration tests passed.');
  } finally {
    await prisma.authRateLimit.deleteMany({ where: { key: { in: [...keys, ipKey] } } });
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
