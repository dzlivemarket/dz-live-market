import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { writeAuditEvent } from '@/lib/audit-log';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function authorize() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (user.role !== 'ADMIN') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  return null;
}

const rateSchema = z.object({
  municipalityCode: z.string().trim().min(1).max(32),
  feeDzd: z.number().finite().min(0).max(100000000),
  minDays: z.number().int().min(0).max(90),
  maxDays: z.number().int().min(0).max(90),
  isActive: z.boolean(),
}).strict().refine(value => value.maxDays >= value.minDays, {
  path: ['maxDays'], message: 'MAX_DAYS_BELOW_MIN_DAYS',
});

export async function GET(request: Request) {
  const denied = await authorize();
  if (denied) return denied;
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get('q') || '').trim().slice(0, 100);
  const wilayaCode = searchParams.get('wilayaCode') || '';
  const page = Math.max(1, Math.min(10000, Number(searchParams.get('page') || 1) || 1));
  const pageSize = 40;
  const where = {
    ...(wilayaCode ? { wilayaCode } : {}),
    ...(q ? { OR: [
      { nameFr: { contains: q, mode: 'insensitive' as const } },
      { nameAr: { contains: q, mode: 'insensitive' as const } },
      { code: { contains: q, mode: 'insensitive' as const } },
      { wilaya: { nameFr: { contains: q, mode: 'insensitive' as const } } },
      { wilaya: { nameAr: { contains: q, mode: 'insensitive' as const } } },
    ] } : {}),
  };
  const [total, municipalities] = await prisma.$transaction([
    prisma.municipality.count({ where }),
    prisma.municipality.findMany({
      where, orderBy: [{ wilayaCode: 'asc' }, { nameFr: 'asc' }],
      skip: (page - 1) * pageSize, take: pageSize,
      select: {
        code: true, nameFr: true, nameAr: true, wilayaCode: true,
        wilaya: { select: { nameFr: true, nameAr: true } },
        deliveryRate: { select: { id: true, feeDzd: true, minDays: true, maxDays: true, isActive: true, updatedAt: true } },
      },
    }),
  ]);
  return NextResponse.json({
    municipalities: municipalities.map(item => ({
      code: item.code, nameFr: item.nameFr, nameAr: item.nameAr,
      wilayaCode: item.wilayaCode, wilayaNameFr: item.wilaya.nameFr, wilayaNameAr: item.wilaya.nameAr,
      rate: item.deliveryRate ? { ...item.deliveryRate, feeDzd: item.deliveryRate.feeDzd.toString() } : null,
    })),
    pagination: { page, pageSize, total, pages: Math.max(1, Math.ceil(total / pageSize)) },
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function PUT(request: Request) {
  const denied = await authorize();
  if (denied) return denied;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  const parsed = rateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'INVALID_INPUT', details: parsed.error.flatten().fieldErrors }, { status: 400 });
  }
  const data = parsed.data;
  const municipality = await prisma.municipality.findUnique({
    where: { code: data.municipalityCode }, select: { code: true },
  });
  if (!municipality) return NextResponse.json({ error: 'MUNICIPALITY_NOT_FOUND' }, { status: 404 });
  const rate = await prisma.$transaction(async tx => {
    const previous = await tx.deliveryRate.findUnique({ where: { municipalityCode: data.municipalityCode }, select: { feeDzd: true, minDays: true, maxDays: true, isActive: true } });
    const updated = await tx.deliveryRate.upsert({
      where: { municipalityCode: data.municipalityCode },
      create: {
        municipalityCode: data.municipalityCode,
        feeDzd: data.feeDzd,
        minDays: data.minDays,
        maxDays: data.maxDays,
        isActive: data.isActive,
      },
      update: {
        feeDzd: data.feeDzd,
        minDays: data.minDays,
        maxDays: data.maxDays,
        isActive: data.isActive,
      },
      select: { id: true, municipalityCode: true, feeDzd: true, minDays: true, maxDays: true, isActive: true, updatedAt: true },
    });
    await writeAuditEvent(tx, {
      actorId: actor.id, actorRole: 'ADMIN',
      action: previous ? 'DELIVERY_RATE_UPDATED' : 'DELIVERY_RATE_CREATED',
      entityType: 'DELIVERY_RATE', entityId: data.municipalityCode,
      metadata: {
        previousFeeDzd: previous?.feeDzd.toString() ?? null,
        newFeeDzd: updated.feeDzd.toString(),
        previousMinDays: previous?.minDays ?? null,
        newMinDays: updated.minDays,
        previousMaxDays: previous?.maxDays ?? null,
        newMaxDays: updated.maxDays,
        previousActive: previous?.isActive ?? null,
        newActive: updated.isActive,
      },
    });
    return updated;
  });
  return NextResponse.json({ rate: { ...rate, feeDzd: rate.feeDzd.toString() } });
}
