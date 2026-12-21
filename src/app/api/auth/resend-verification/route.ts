import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { consumeAuthAttempt } from '@/lib/auth-rate-limit';
import { issueAuthToken } from '@/lib/auth-tokens';
import { sendAuthEmail } from '@/lib/auth-email';

export const runtime = 'nodejs';
const schema = z.object({ email: z.string().trim().email().max(254).transform(v => v.toLowerCase()) }).strict();

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  const limit = await consumeAuthAttempt(parsed.data.email);
  if (limit.limited) return NextResponse.json({ error: 'TOO_MANY_ATTEMPTS' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds), 'Cache-Control': 'no-store' } });

  try {
    const user = await prisma.user.findUnique({ where: { email: parsed.data.email }, select: { id: true, email: true, preferredLocale: true, emailVerifiedAt: true } });
    if (user && !user.emailVerifiedAt) {
      const token = await issueAuthToken(user.id, 'EMAIL_VERIFICATION');
      await sendAuthEmail({ to: user.email, token, kind: 'verification', locale: user.preferredLocale });
    }
    return NextResponse.json({ success: true, message: 'If the account needs verification, an email has been sent.' }, { status: 202, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'EMAIL_DELIVERY_UNAVAILABLE' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
