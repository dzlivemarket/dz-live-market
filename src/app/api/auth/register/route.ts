import { NextResponse } from 'next/server';
import { hash } from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { assertAuthConfiguration } from '@/lib/auth';
import { registerSchema } from '@/lib/auth-validation';
import { consumeAuthAttempt } from '@/lib/auth-rate-limit';
import { issueAuthToken } from '@/lib/auth-tokens';
import { sendAuthEmail } from '@/lib/auth-email';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'INVALID_INPUT', details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }

    assertAuthConfiguration();
    const { fullName, email, password, preferredLocale } = parsed.data;
    const rateLimit = await consumeAuthAttempt(email, request);
    if (rateLimit.limited) {
      return NextResponse.json(
        { error: 'TOO_MANY_ATTEMPTS' },
        { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSeconds), 'Cache-Control': 'no-store' } },
      );
    }
    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) {
      return NextResponse.json({ error: 'ACCOUNT_ALREADY_EXISTS' }, { status: 409 });
    }

    const passwordHash = await hash(password, 12);
    const user = await prisma.user.create({
      data: {
        fullName,
        email,
        passwordHash,
        preferredLocale,
        role: 'CUSTOMER',
      },
      select: { id: true, email: true, fullName: true, preferredLocale: true },
    });

    const verificationToken = await issueAuthToken(user.id, 'EMAIL_VERIFICATION');
    try {
      await sendAuthEmail({ to: user.email, token: verificationToken, kind: 'verification', locale: user.preferredLocale });
    } catch {
      return NextResponse.json(
        { error: 'EMAIL_DELIVERY_UNAVAILABLE', message: 'Account created. Request a new verification email after email delivery is configured.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    return NextResponse.json({ user, verificationRequired: true }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof Error && error.message.includes('Unique constraint')) {
      return NextResponse.json({ error: 'ACCOUNT_ALREADY_EXISTS' }, { status: 409 });
    }
    return NextResponse.json({ error: 'REGISTRATION_FAILED' }, { status: 500 });
  }
}
