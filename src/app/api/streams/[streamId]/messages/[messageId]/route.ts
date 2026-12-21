import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { broadcastChatMessageHidden } from '@/lib/live-chat-events';

export const runtime = 'nodejs';
type Context = { params: Promise<{ streamId: string; messageId: string }> };
const schema = z.object({ isHidden: z.boolean() }).strict();

export async function PATCH(request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });

  const { streamId, messageId } = await context.params;
  const message = await prisma.chatMessage.findFirst({
    where: { id: messageId, streamId },
    select: { id: true, stream: { select: { seller: { select: { userId: true } } } } },
  });
  if (!message) return NextResponse.json({ error: 'MESSAGE_NOT_FOUND' }, { status: 404 });

  const isStreamOwner = message.stream.seller.userId === user.id;
  const isModerator = user.role === 'MODERATOR' || user.role === 'ADMIN';
  if (!isStreamOwner && !isModerator) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  await prisma.chatMessage.update({
    where: { id: messageId },
    data: { isHidden: parsed.data.isHidden },
  });
  if (parsed.data.isHidden) await broadcastChatMessageHidden(streamId, messageId);
  return NextResponse.json({ success: true });
}
