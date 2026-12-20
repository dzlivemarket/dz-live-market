import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { addressInputSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const addresses = await prisma.address.findMany({
    where: { userId: user.id },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    select: {
      id: true, fullName: true, phone: true, street: true, postalCode: true,
      municipalityCode: true, isDefault: true,
      municipality: { select: { nameFr: true, nameAr: true, wilaya: { select: { code: true, nameFr: true, nameAr: true } } } },
    },
  });
  return NextResponse.json({ addresses }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  const parsed = addressInputSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT', details: parsed.error.flatten().fieldErrors }, { status: 400 });

  const municipality = await prisma.municipality.findUnique({
    where: { code: parsed.data.municipalityCode }, select: { code: true },
  });
  if (!municipality) return NextResponse.json({ error: 'MUNICIPALITY_NOT_FOUND' }, { status: 400 });

  const address = await prisma.$transaction(async tx => {
    const existing = await tx.address.count({ where: { userId: user.id } });
    return tx.address.create({
      data: {
        ...parsed.data,
        userId: user.id,
        isDefault: existing === 0,
      },
      select: {
        id: true, fullName: true, phone: true, street: true, postalCode: true,
        municipalityCode: true, isDefault: true,
      },
    });
  });
  return NextResponse.json({ address }, { status: 201 });
}
