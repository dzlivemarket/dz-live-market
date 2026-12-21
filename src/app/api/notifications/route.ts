import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const updateSchema = z.object({
  ids: z.array(z.string().min(1).max(64)).max(50).optional(),
  markAll: z.boolean().optional(),
}).strict().refine(value => value.markAll === true || (Array.isArray(value.ids) && value.ids.length > 0), {
  message: 'Provide notification IDs or markAll.',
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });

  const [notifications, unreadCount] = await prisma.$transaction([
    prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 40,
      select: {
        id: true, type: true, titleFr: true, titleAr: true,
        bodyFr: true, bodyAr: true, href: true, readAt: true, createdAt: true,
      },
    }),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);

  return NextResponse.json({ notifications, unreadCount }, {
    headers: { 'Cache-Control': 'private, no-store, max-age=0' },
  });
}

export async function PATCH(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });

  const body: unknown = await request.json().catch(() => null);
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  }

  const where = parsed.data.markAll
    ? { userId: user.id, readAt: null }
    : { userId: user.id, id: { in: parsed.data.ids! }, readAt: null };

  const result = await prisma.notification.updateMany({
    where,
    data: { readAt: new Date() },
  });

  return NextResponse.json({ updated: result.count }, {
    headers: { 'Cache-Control': 'private, no-store, max-age=0' },
  });
}
