import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { sellerApplicationSchema } from '@/lib/seller-validation';

export const runtime = 'nodejs';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });

  const seller = await prisma.seller.findUnique({
    where: { userId: user.id },
    select: {
      id: true, shopNameFr: true, shopNameAr: true, descriptionFr: true,
      descriptionAr: true, status: true, wilayaCode: true, municipalityCode: true,
      createdAt: true,
    },
  });
  return NextResponse.json({ application: seller });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (user.role === 'ADMIN' || user.role === 'MODERATOR') {
    return NextResponse.json({ error: 'ROLE_NOT_ELIGIBLE' }, { status: 403 });
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = sellerApplicationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'INVALID_INPUT', details: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const municipality = await prisma.municipality.findUnique({
    where: { code: data.municipalityCode },
    select: { code: true, wilayaCode: true },
  });
  if (!municipality || municipality.wilayaCode !== data.wilayaCode) {
    return NextResponse.json({ error: 'INVALID_MUNICIPALITY_FOR_WILAYA' }, { status: 400 });
  }

  const existing = await prisma.seller.findUnique({ where: { userId: user.id }, select: { id: true, status: true } });
  if (existing && existing.status !== 'REJECTED') {
    return NextResponse.json({ error: 'APPLICATION_ALREADY_EXISTS', status: existing.status }, { status: 409 });
  }

  const application = await prisma.$transaction(async tx => {
    const saved = existing
      ? await tx.seller.update({
          where: { id: existing.id },
          data: { ...data, status: 'PENDING' },
          select: { id: true, shopNameFr: true, status: true, wilayaCode: true, municipalityCode: true },
        })
      : await tx.seller.create({
          data: { ...data, userId: user.id, status: 'PENDING' },
          select: { id: true, shopNameFr: true, status: true, wilayaCode: true, municipalityCode: true },
        });

    const admins = await tx.user.findMany({
      where: { role: 'ADMIN', isActive: true },
      select: { id: true },
    });
    if (admins.length) {
      const submittedAt = Date.now();
      await tx.notification.createMany({
        data: admins.map(admin => ({
          userId: admin.id,
          type: 'SELLER_APPLICATION',
          titleFr: 'Nouvelle demande vendeur',
          titleAr: 'طلب انضمام بائع جديد',
          bodyFr: `${saved.shopNameFr} a soumis une demande de vendeur.`,
          bodyAr: `${saved.shopNameFr} أرسل طلباً للانضمام كبائع.`,
          href: '/admin/sellers',
          dedupeKey: `seller-application:${saved.id}:${submittedAt}`,
        })),
        skipDuplicates: true,
      });
    }

    return saved;
  });

  return NextResponse.json({ application }, { status: existing ? 200 : 201 });
}
