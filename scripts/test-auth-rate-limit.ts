import { createHash, randomUUID } from 'node:crypto';
import { prisma } from '../src/lib/prisma';
import { consumeAuthAttempt } from '../src/lib/auth-rate-limit';

async function main() {
  const suffix = randomUUID();
  const email = `auth-rate-limit-${suffix}@example.test`;
  const independentEmail = `auth-rate-limit-independent-${suffix}@example.test`;
  const keys = [email, independentEmail].map(value =>
    createHash('sha256').update(value).digest('hex'),
  );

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

    console.log('Authentication rate-limit integration test passed.');
  } finally {
    await prisma.authRateLimit.deleteMany({ where: { key: { in: keys } } });
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
