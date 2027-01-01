import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { prisma } from '@/lib/prisma';

const WINDOW_MS = 15 * 60 * 1000;
const EMAIL_MAX_ATTEMPTS = 8;
const IP_MAX_ATTEMPTS = 40;
const IP_HEADER_ALLOWLIST = new Set(['cf-connecting-ip', 'x-real-ip']);

type LimitResult = { limited: boolean; retryAfterSeconds: number };

function keyHash(namespace: 'email' | 'ip', value: string) {
  return createHash('sha256')
    .update(`${namespace}:${value.trim().toLowerCase()}`)
    .digest('hex');
}

function trustedClientIp(request?: Request): string | null {
  if (!request || process.env.AUTH_RATE_LIMIT_TRUST_PROXY !== 'true') return null;
  const header = process.env.AUTH_RATE_LIMIT_IP_HEADER?.trim().toLowerCase();
  if (!header || !IP_HEADER_ALLOWLIST.has(header)) throw new Error('AUTH_RATE_LIMIT_IP_HEADER_INVALID');
  const value = request.headers.get(header)?.trim();
  if (!value || value.includes(',') || value.includes(' ') || !isIP(value)) {
    throw new Error('TRUSTED_CLIENT_IP_UNAVAILABLE');
  }
  return value.toLowerCase();
}

/** Inject either generated Prisma client; both expose the same rate-limit queries. */
export function createAuthRateLimiter(database: unknown) {
  // Prisma's independently generated Node and Cloudflare clients have incompatible
  // nominal transaction types despite sharing the same runtime query contract.
  const db = database as typeof prisma;
  async function consumeKeys(keys: Array<{ hash: string; maxAttempts: number }>): Promise<LimitResult[]> {
    if (keys.length === 0) return [];
    const now = new Date();
    const windowStart = new Date(now.getTime() - WINDOW_MS);
    return db.$transaction(async tx => {
      const output: LimitResult[] = [];
      for (const item of keys) {
        const rows = await tx.$queryRaw<Array<{ requestCount: number; blockedUntil: Date | null }>>`
          INSERT INTO "AuthRateLimit"
            ("key", "windowStartedAt", "requestCount", "blockedUntil", "updatedAt")
          VALUES (${item.hash}, ${now}, 1, NULL, ${now})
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
              WHEN "AuthRateLimit"."requestCount" + 1 > ${item.maxAttempts}
                THEN "AuthRateLimit"."windowStartedAt" + INTERVAL '15 minutes'
              ELSE "AuthRateLimit"."blockedUntil"
            END,
            "updatedAt" = ${now}
          RETURNING "requestCount", "blockedUntil"
        `;
        const blockedUntil = rows[0]?.blockedUntil;
        const retryAfterSeconds = blockedUntil && blockedUntil > now
          ? Math.max(1, Math.ceil((blockedUntil.getTime() - now.getTime()) / 1000))
          : 0;
        output.push({ limited: retryAfterSeconds > 0, retryAfterSeconds });
      }
      await tx.authRateLimit.deleteMany({
        where: { updatedAt: { lt: new Date(now.getTime() - 24 * 60 * 60 * 1000) } },
      });
      return output;
    });
  }

  async function consumeAuthIpAttempt(request: Request): Promise<LimitResult> {
    const ip = trustedClientIp(request);
    if (!ip) return { limited: false, retryAfterSeconds: 0 };
    const [result] = await consumeKeys([{ hash: keyHash('ip', ip), maxAttempts: IP_MAX_ATTEMPTS }]);
    return result;
  }

  async function consumeAuthAttempt(email: string, request?: Request): Promise<LimitResult> {
    const keys = [{ hash: keyHash('email', email), maxAttempts: EMAIL_MAX_ATTEMPTS }];
    const ip = trustedClientIp(request);
    if (ip) keys.push({ hash: keyHash('ip', ip), maxAttempts: IP_MAX_ATTEMPTS });
    const results = await consumeKeys(keys);
    return results.reduce<LimitResult>((combined, result) => ({
      limited: combined.limited || result.limited,
      retryAfterSeconds: Math.max(combined.retryAfterSeconds, result.retryAfterSeconds),
    }), { limited: false, retryAfterSeconds: 0 });
  }
  return { consumeAuthAttempt, consumeAuthIpAttempt };
}

const productionRateLimiter = createAuthRateLimiter(prisma);
export const consumeAuthAttempt = productionRateLimiter.consumeAuthAttempt;
export const consumeAuthIpAttempt = productionRateLimiter.consumeAuthIpAttempt;
