import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { writeAuditEvent } from '@/lib/audit-log';

export const runtime = 'nodejs';

const schema = z.object({
  slug: z.string().trim().min(2).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
  nameFr: z.string().trim().min(2).max(120).optional(),
  nameAr: z.string().trim().min(2).max(120).optional(),
  parentId: z.string().trim().min(1).max(128).nullable().optional(),
}).strict();
type Context = { params: Promise<{ categoryId: string }> };

async function authorize() {
  const user = await getCurrentUser();
  return user?.role === 'ADMIN' ? null : NextResponse.json({ error: user ? 'FORBIDDEN' : 'UNAUTHENTICATED' }, { status: user ? 403 : 401 });
}

export async function PATCH(request: Request, context: Context) {
  const denied = await authorize();
  if (denied) return denied;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success || Object.keys(parsed.data || {}).length === 0) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  const { categoryId } = await context.params;
  const existing = await prisma.category.findUnique({ where: { id: categoryId }, select: { id: true, parentId: true } });
  if (!existing) return NextResponse.json({ error: 'CATEGORY_NOT_FOUND' }, { status: 404 });
  const parentId = parsed.data.parentId;
  if (parentId !== undefined) {
    if (parentId === categoryId) return NextResponse.json({ error: 'INVALID_PARENT' }, { status: 400 });
    if (parentId && !(await prisma.category.findUnique({ where: { id: parentId }, select: { id: true } }))) return NextResponse.json({ error: 'PARENT_NOT_FOUND' }, { status: 400 });
    if (parentId) {
      const descendants = await prisma.category.findMany({ select: { id: true, parentId: true } });
      const childrenByParent = new Map<string, string[]>();
      for (const item of descendants) if (item.parentId) childrenByParent.set(item.parentId, [...(childrenByParent.get(item.parentId) || []), item.id]);
      const stack = [...(childrenByParent.get(categoryId) || [])];
      const seen = new Set<string>();
      while (stack.length) {
        const id = stack.pop()!;
        if (id === parentId) return NextResponse.json({ error: 'CATEGORY_CYCLE' }, { status: 400 });
        if (!seen.has(id)) { seen.add(id); stack.push(...(childrenByParent.get(id) || [])); }
      }
    }
  }
  try {
    const category = await prisma.$transaction(async tx => {
      const updated = await tx.category.update({ where: { id: categoryId }, data: parsed.data });
      await writeAuditEvent(tx, { actorId: actor.id, actorRole: 'ADMIN', action: 'CATEGORY_UPDATED', entityType: 'CATEGORY', entityId: categoryId, metadata: { slug: parsed.data.slug ?? null, nameFrChanged: parsed.data.nameFr !== undefined, nameArChanged: parsed.data.nameAr !== undefined, parentChanged: parsed.data.parentId !== undefined } });
      return updated;
    });
    return NextResponse.json({ category });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') return NextResponse.json({ error: 'SLUG_ALREADY_EXISTS' }, { status: 409 });
    throw error;
  }
}

export async function DELETE(_request: Request, context: Context) {
  const denied = await authorize();
  if (denied) return denied;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const { categoryId } = await context.params;
  const category = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { id: true, _count: { select: { products: true, children: true } } },
  });
  if (!category) return NextResponse.json({ error: 'CATEGORY_NOT_FOUND' }, { status: 404 });
  if (category._count.products || category._count.children) {
    return NextResponse.json({ error: 'CATEGORY_IN_USE', products: category._count.products, children: category._count.children }, { status: 409 });
  }
  await prisma.$transaction(async tx => {
    await tx.category.delete({ where: { id: categoryId } });
    await writeAuditEvent(tx, { actorId: actor.id, actorRole: 'ADMIN', action: 'CATEGORY_DELETED', entityType: 'CATEGORY', entityId: categoryId });
  });
  return NextResponse.json({ success: true });
}
