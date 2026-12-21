import { createHash, randomBytes } from 'node:crypto';
import { prisma } from '@/lib/prisma';

export type AuthTokenPurpose = 'EMAIL_VERIFICATION' | 'PASSWORD_RESET';

const TOKEN_TTL_MS: Record<AuthTokenPurpose, number> = {
  EMAIL_VERIFICATION: 24 * 60 * 60 * 1000,
  PASSWORD_RESET: 60 * 60 * 1000,
};

export function hashAuthToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export async function issueAuthToken(userId: string, purpose: AuthTokenPurpose) {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = hashAuthToken(token);
  const expiresAt = new Date(Date.now() + TOKEN_TTL_MS[purpose]);

  await prisma.$transaction([
    prisma.userAuthToken.updateMany({
      where: { userId, purpose, usedAt: null },
      data: { usedAt: new Date() },
    }),
    prisma.userAuthToken.create({
      data: { userId, purpose, tokenHash, expiresAt },
      select: { id: true },
    }),
  ]);

  return token;
}
