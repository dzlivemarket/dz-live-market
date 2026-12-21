import { createHash } from 'node:crypto';
import { prisma } from '@/lib/prisma';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 8;

export async function consumeAuthAttempt(email: string) {
  const now = new Date();
  const windowStart = new Date(now.getTime() - WINDOW_MS);
  const key = createHash('sha256')
    .update(email.trim().toLowerCase())
    .digest('hex');

  const result = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{
      requestCount: number;
      blockedUntil: Date | null;
    }>>`
      INSERT INTO "AuthRateLimit"
        ("key", "windowStartedAt", "requestCount", "blockedUntil", "updatedAt")
      VALUES (${key}, ${now}, 1, NULL, ${now})
      ON CONFLICT ("key") DO UPDATE SET
        "windowStartedAt" = CASE
          WHEN "AuthRateLimit"."windowStartedAt" <= ${windowStart} THEN ${now}
          ELSE "AuthRateLimit"."windowStartedAt"
        END,
        "requestCount" = CASE
          WHEN "AuthRateLimit"."windowStartedAt" <= ${windowStart} THEN 1
          ELSE "AuthRateLimit"."requestCount" + 1
        END,
        "blockedUntil" = CASE
          WHEN "AuthRateLimit"."windowStartedAt" <= ${windowStart} THEN NULL
          WHEN "AuthRateLimit"."blockedUntil" > ${now} THEN "AuthRateLimit"."blockedUntil"
          WHEN "AuthRateLimit"."requestCount" + 1 >= ${MAX_ATTEMPTS} THEN "AuthRateLimit"."windowStartedAt" + INTERVAL '15 minutes'
          ELSE "AuthRateLimit"."blockedUntil"
        END,
        "updatedAt" = ${now}
      RETURNING "requestCount", "blockedUntil"
    `;

    await tx.authRateLimit.deleteMany({
      where: { updatedAt: { lt: new Date(now.getTime() - 24 * 60 * 60 * 1000) } },
    });

    return rows[0];
  });

  const retryAfterSeconds = result.blockedUntil && result.blockedUntil > now
    ? Math.max(1, Math.ceil((result.blockedUntil.getTime() - now.getTime()) / 1000))
    : 0;

  return {
    limited: retryAfterSeconds > 0,
    retryAfterSeconds,
  };
}
