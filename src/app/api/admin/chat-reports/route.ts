import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (user.role !== 'ADMIN' && user.role !== 'MODERATOR') {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }
  const reports = await prisma.chatMessageReport.findMany({
    where: { status: 'OPEN' },
    orderBy: { createdAt: 'asc' },
    take: 100,
    select: {
      id: true, reason: true, createdAt: true,
      reporter: { select: { fullName: true } },
      message: {
        select: {
          id: true, body: true, isHidden: true,
          user: { select: { fullName: true } },
          stream: { select: { id: true, titleFr: true, titleAr: true } },
        },
      },
    },
  });
  return NextResponse.json({ reports }, { headers: { 'Cache-Control': 'private, no-store' } });
}

const updateSchema = z.object({
  status: z.enum(['REVIEWED', 'DISMISSED']),
  hideMessage: z.boolean().default(false),
}).strict();

type Context = { params: Promise<{ reportId: string }> };

export async function PATCH(request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (user.role !== 'ADMIN' && user.role !== 'MODERATOR') {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  const { reportId } = await context.params;
  const report = await prisma.chatMessageReport.findUnique({
    where: { id: reportId },
    select: { id: true, messageId: true },
  });
  if (!report) return NextResponse.json({ error: 'REPORT_NOT_FOUND' }, { status: 404 });

  await prisma.$transaction(async tx => {
    await tx.chatMessageReport.update({
      where: { id: reportId },
      data: { status: parsed.data.status },
    });
    if (parsed.data.hideMessage) {
      await tx.chatMessage.update({
        where: { id: report.messageId },
        data: { isHidden: true },
      });
    }
  });
  return NextResponse.json({ success: true });
}
