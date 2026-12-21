import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { hashAuthToken } from '@/lib/auth-tokens';
import { createSession } from '@/lib/auth';
import { consumeAuthIpAttempt } from '@/lib/auth-rate-limit';

export const runtime = 'nodejs';
const schema = z.object({ token: z.string().min(20).max(200) }).strict();

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_OR_EXPIRED_TOKEN' }, { status: 400 });

  const ipLimit = await consumeAuthIpAttempt(request);
  if (ipLimit.limited) return NextResponse.json({ error: 'TOO_MANY_ATTEMPTS' }, { status: 429, headers: { 'Retry-After': String(ipLimit.retryAfterSeconds), 'Cache-Control': 'no-store' } });

  const now = new Date();
  const tokenHash = hashAuthToken(parsed.data.token);
  let verifiedUser: { id: string; email: string; fullName: string; preferredLocale: 'fr' | 'ar' } | null = null;

  // PostgreSQL may abort a Serializable transaction with P2034 under contention.
  // Retry that transient conflict instead of incorrectly treating a valid token as expired.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      verifiedUser = await prisma.$transaction(async (tx) => {
        const record = await tx.userAuthToken.findFirst({
          where: { tokenHash, purpose: 'EMAIL_VERIFICATION', usedAt: null, expiresAt: { gt: now } },
          select: { id: true, userId: true, user: { select: { id: true, email: true, fullName: true, preferredLocale: true, emailVerifiedAt: true } } },
        });
        if (!record || record.user.emailVerifiedAt) return null;
        const claimed = await tx.userAuthToken.updateMany({
          where: { id: record.id, usedAt: null, expiresAt: { gt: now } },
          data: { usedAt: now },
        });
        if (claimed.count !== 1) return null;
        await tx.user.update({ where: { id: record.userId }, data: { emailVerifiedAt: now } });
        return {
          id: record.user.id,
          email: record.user.email,
          fullName: record.user.fullName,
          preferredLocale: record.user.preferredLocale,
        };
      }, { isolationLevel: 'Serializable' });
      break;
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
      if (code === 'P2034' && attempt < 2) continue;
      console.error('EMAIL_VERIFICATION_TRANSACTION_FAILED', code || 'UNKNOWN');
      return NextResponse.json({ error: 'VERIFICATION_TEMPORARILY_UNAVAILABLE' }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
    }
  }

  if (!verifiedUser) return NextResponse.json({ error: 'INVALID_OR_EXPIRED_TOKEN' }, { status: 400 });
  await createSession(verifiedUser.id);
  return NextResponse.json({ user: verifiedUser });
}
