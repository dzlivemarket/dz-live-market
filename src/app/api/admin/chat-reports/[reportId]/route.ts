import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { writeAuditEvent } from '@/lib/audit-log';
import { broadcastChatMessageHidden } from '@/lib/live-chat-events';

export const runtime = 'nodejs';
type Context = { params: Promise<{ reportId: string }> };
const schema = z.object({
  status: z.enum(['REVIEWED', 'DISMISSED']),
  hideMessage: z.boolean().default(false),
}).strict();

export async function PATCH(request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (user.role !== 'ADMIN' && user.role !== 'MODERATOR') {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  const { reportId } = await context.params;
  const report = await prisma.chatMessageReport.findUnique({
    where: { id: reportId },
    select: { id: true, messageId: true, message: { select: { streamId: true } } },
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
    await writeAuditEvent(tx, {
      actorId: user.id, actorRole: user.role as 'ADMIN' | 'MODERATOR',
      action: 'CHAT_REPORT_REVIEWED', entityType: 'CHAT_REPORT', entityId: reportId,
      metadata: { status: parsed.data.status, hideMessage: parsed.data.hideMessage },
    });
  });
  if (parsed.data.hideMessage) {
    await broadcastChatMessageHidden(report.message.streamId, report.messageId);
  }
  return NextResponse.json({ success: true });
}
