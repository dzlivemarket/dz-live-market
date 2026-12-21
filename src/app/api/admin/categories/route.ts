import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { writeAuditEvent } from '@/lib/audit-log';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const categorySchema = z.object({
  slug: z.string().trim().min(2).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  nameFr: z.string().trim().min(2).max(120),
  nameAr: z.string().trim().min(2).max(120),
  parentId: z.string().trim().min(1).max(128).nullable().optional(),
}).strict();

async function isAdmin() {
  const user = await getCurrentUser();
  return user?.role === 'ADMIN';
}

export async function GET() {
  if (!(await isAdmin())) {
    const user = await getCurrentUser();
    return NextResponse.json({ error: user ? 'FORBIDDEN' : 'UNAUTHENTICATED' }, { status: user ? 403 : 401 });
  }
  const categories = await prisma.category.findMany({
    orderBy: [{ parentId: 'asc' }, { nameFr: 'asc' }],
    select: {
      id: true, slug: true, nameFr: true, nameAr: true, parentId: true,
      _count: { select: { products: true, children: true } },
      parent: { select: { id: true, nameFr: true, nameAr: true } },
    },
  });
  return NextResponse.json({ categories }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (user.role !== 'ADMIN') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  const body: unknown = await request.json().catch(() => null);
  const parsed = categorySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT', details: parsed.error.flatten().fieldErrors }, { status: 400 });
  const data = parsed.data;
  if (data.parentId && !(await prisma.category.findUnique({ where: { id: data.parentId }, select: { id: true } }))) {
    return NextResponse.json({ error: 'PARENT_NOT_FOUND' }, { status: 400 });
  }
  try {
    const category = await prisma.$transaction(async tx => {
      const created = await tx.category.create({ data: { ...data, parentId: data.parentId || null } });
      await writeAuditEvent(tx, { actorId: user.id, actorRole: 'ADMIN', action: 'CATEGORY_CREATED', entityType: 'CATEGORY', entityId: created.id, metadata: { slug: created.slug } });
      return created;
    });
    return NextResponse.json({ category }, { status: 201 });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      return NextResponse.json({ error: 'SLUG_ALREADY_EXISTS' }, { status: 409 });
    }
    throw error;
  }
}
