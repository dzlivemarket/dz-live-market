import { NextResponse } from 'next/server';
import { compare } from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { assertAuthConfiguration, createSession } from '@/lib/auth';
import { loginSchema } from '@/lib/auth-validation';
import { consumeAuthAttempt } from '@/lib/auth-rate-limit';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    assertAuthConfiguration();
    const body: unknown = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
    }

    const rateLimit = await consumeAuthAttempt(parsed.data.email, request);
    if (rateLimit.limited) {
      return NextResponse.json(
        { error: 'TOO_MANY_ATTEMPTS' },
        { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSeconds), 'Cache-Control': 'no-store' } },
      );
    }

    const user = await prisma.user.findUnique({
      where: { email: parsed.data.email },
      select: {
        id: true,
        email: true,
        fullName: true,
        passwordHash: true,
        preferredLocale: true,
        isActive: true,
        emailVerifiedAt: true,
      },
    });

    const validPassword = user
      ? await compare(parsed.data.password, user.passwordHash)
      : false;

    if (!user || !validPassword || !user.isActive) {
      return NextResponse.json({ error: 'INVALID_CREDENTIALS' }, { status: 401 });
    }

    if (!user.emailVerifiedAt) {
      return NextResponse.json({ error: 'EMAIL_NOT_VERIFIED' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
    }

    await createSession(user.id);
    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        preferredLocale: user.preferredLocale,
      },
    });
  } catch {
    return NextResponse.json({ error: 'LOGIN_FAILED' }, { status: 500 });
  }
}
