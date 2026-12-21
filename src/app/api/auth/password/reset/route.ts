import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hash } from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { hashAuthToken } from '@/lib/auth-tokens';

export const runtime = 'nodejs';
const schema = z.object({ token: z.string().min(20).max(200), password: z.string().min(10).max(128) }).strict();

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  const now = new Date();
  const tokenHash = hashAuthToken(parsed.data.token);
  const candidate = await prisma.userAuthToken.findFirst({
    where: { tokenHash, purpose: 'PASSWORD_RESET', usedAt: null, expiresAt: { gt: now } },
    select: { id: true },
  });
  if (!candidate) return NextResponse.json({ error: 'INVALID_OR_EXPIRED_TOKEN' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });

  const passwordHash = await hash(parsed.data.password, 12);
  const changed = await prisma.$transaction(async (tx) => {
    const record = await tx.userAuthToken.findFirst({
      where: { tokenHash, purpose: 'PASSWORD_RESET', usedAt: null, expiresAt: { gt: now } },
      select: { id: true, userId: true },
    });
    if (!record) return false;
    const claimed = await tx.userAuthToken.updateMany({
      where: { id: record.id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (claimed.count !== 1) return false;
    await tx.user.update({ where: { id: record.userId }, data: { passwordHash } });
    await tx.userAuthToken.updateMany({
      where: { userId: record.userId, purpose: 'PASSWORD_RESET', usedAt: null },
      data: { usedAt: now },
    });
    await tx.userSession.updateMany({
      where: { userId: record.userId, revokedAt: null },
      data: { revokedAt: now },
    });
    return true;
  }, { isolationLevel: 'Serializable' }).catch(() => false);

  if (!changed) return NextResponse.json({ error: 'INVALID_OR_EXPIRED_TOKEN' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  return NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } });
}
