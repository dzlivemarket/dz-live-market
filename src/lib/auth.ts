import { randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { SignJWT, jwtVerify } from 'jose';
import { prisma } from '@/lib/prisma';

const COOKIE_NAME = 'dzlm_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export function assertAuthConfiguration() { getSecret(); }

function getSecret() {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) {
    throw new Error('SESSION_SECRET must contain at least 32 characters.');
  }
  return new TextEncoder().encode(value);
}

export type AuthUser = {
  id: string;
  email: string;
  fullName: string;
  role: 'CUSTOMER' | 'SELLER' | 'MODERATOR' | 'ADMIN';
  preferredLocale: 'fr' | 'ar';
};

export async function createSession(userId: string) {
  const jti = randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  const token = await new SignJWT({ purpose: 'user-session' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setJti(jti)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getSecret());

  await prisma.userSession.create({
    data: { jti, userId, expiresAt },
  });

  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function destroySession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  try {
    if (token) {
      let jti: string | undefined;
      try {
        const { payload } = await jwtVerify(token, getSecret(), {
          algorithms: ['HS256'],
        });
        if (typeof payload.jti === 'string') jti = payload.jti;
      } catch {
        // Invalid or expired tokens need no server-side revocation.
      }

      if (jti) {
        await prisma.userSession.updateMany({
          where: { jti, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    }
  } finally {
    // Clear the browser cookie even if the database is temporarily unavailable.
    cookieStore.set(COOKIE_NAME, '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
  }
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, getSecret(), {
      algorithms: ['HS256'],
    });
    if (
      payload.purpose !== 'user-session' ||
      typeof payload.sub !== 'string' ||
      typeof payload.jti !== 'string'
    ) {
      return null;
    }

    const session = await prisma.userSession.findUnique({
      where: { jti: payload.jti },
      select: { userId: true, expiresAt: true, revokedAt: true },
    });
    if (
      !session ||
      session.userId !== payload.sub ||
      session.revokedAt !== null ||
      session.expiresAt.getTime() <= Date.now()
    ) {
      return null;
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        preferredLocale: true,
        isActive: true,
        emailVerifiedAt: true,
      },
    });

    if (!user || !user.isActive || !user.emailVerifiedAt) return null;
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      preferredLocale: user.preferredLocale,
    };
  } catch {
    return null;
  }
}

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) throw new Error('UNAUTHENTICATED');
  return user;
}

export async function requireRole(
  allowedRoles: AuthUser['role'][],
) {
  const user = await requireUser();
  if (!allowedRoles.includes(user.role)) throw new Error('FORBIDDEN');
  return user;
}
