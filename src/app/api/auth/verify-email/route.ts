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
  const result = await prisma.$transaction(async (tx) => {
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
    return record.user;
  }, { isolationLevel: 'Serializable' }).catch(() => null);

  if (!result) return NextResponse.json({ error: 'INVALID_OR_EXPIRED_TOKEN' }, { status: 400 });
  await createSession(result.id);
  return NextResponse.json({ user: { id: result.id, email: result.email, fullName: result.fullName, preferredLocale: result.preferredLocale } });
}
