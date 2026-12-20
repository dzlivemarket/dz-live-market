import { NextResponse } from 'next/server';
import { compare } from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { assertAuthConfiguration, createSession } from '@/lib/auth';
import { loginSchema } from '@/lib/auth-validation';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    assertAuthConfiguration();
    const body: unknown = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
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
      },
    });

    const validPassword = user
      ? await compare(parsed.data.password, user.passwordHash)
      : false;

    if (!user || !validPassword || !user.isActive) {
      return NextResponse.json({ error: 'INVALID_CREDENTIALS' }, { status: 401 });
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
