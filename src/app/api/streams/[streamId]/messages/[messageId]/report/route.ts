import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';

type Context = { params: Promise<{ streamId: string; messageId: string }> };
const schema = z.object({ reason: z.string().trim().min(3).max(300) }).strict();

export async function POST(request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_REPORT' }, { status: 400 });

  const { streamId, messageId } = await context.params;
  const message = await prisma.chatMessage.findFirst({
    where: { id: messageId, streamId, stream: { status: 'LIVE' }, userId: { not: user.id } },
    select: { id: true },
  });
  if (!message) return NextResponse.json({ error: 'MESSAGE_NOT_REPORTABLE' }, { status: 404 });

  try {
    await prisma.chatMessageReport.create({
      data: { messageId, reporterId: user.id, reason: parsed.data.reason },
    });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      return NextResponse.json({ error: 'ALREADY_REPORTED' }, { status: 409 });
    }
    throw error;
  }
  return NextResponse.json({ success: true }, { status: 201 });
}
