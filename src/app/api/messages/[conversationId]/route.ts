import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ conversationId: string }> };
const messageSchema = z.object({ body: z.string().trim().min(1).max(2000) }).strict();
const readSchema = z.object({ markRead: z.literal(true) }).strict();

async function getParticipant(conversationId: string, userId: string) {
  return prisma.directConversation.findFirst({
    where: {
      id: conversationId,
      OR: [{ customerId: userId }, { seller: { userId } }],
    },
    select: {
      id: true,
      customerId: true,
      order: { select: { orderNumber: true } },
      seller: { select: { userId: true, status: true, user: { select: { isActive: true } } } },
    },
  });
}

export async function GET(_request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const { conversationId } = await context.params;
  const conversation = await getParticipant(conversationId, user.id);
  if (!conversation) return NextResponse.json({ error: 'CONVERSATION_NOT_FOUND' }, { status: 404 });
  if (conversation.seller.status !== 'APPROVED' || !conversation.seller.user.isActive) {
    return NextResponse.json({ error: 'CONVERSATION_UNAVAILABLE' }, { status: 404 });
  }

  const rows = await prisma.directMessage.findMany({
    where: { conversationId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 100,
    select: {
      id: true, body: true, senderId: true, createdAt: true, readAt: true,
      sender: { select: { fullName: true } },
    },
  });
  return NextResponse.json({
    messages: rows.reverse().map(row => ({
      id: row.id, body: row.body, senderId: row.senderId,
      senderName: row.sender.fullName, isMine: row.senderId === user.id,
      createdAt: row.createdAt, readAt: row.readAt,
    })),
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  const parsed = messageSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_MESSAGE' }, { status: 400 });

  const { conversationId } = await context.params;
  const participant = await getParticipant(conversationId, user.id);
  if (!participant) return NextResponse.json({ error: 'CONVERSATION_NOT_FOUND' }, { status: 404 });
  if (participant.seller.status !== 'APPROVED' || !participant.seller.user.isActive) {
    return NextResponse.json({ error: 'CONVERSATION_UNAVAILABLE' }, { status: 404 });
  }

  type SendResult =
    | { kind: 'limited' }
    | { kind: 'created'; message: { id: string; body: string; createdAt: Date } }
    | { kind: 'conflict' };
  const result: SendResult = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${conversationId}), hashtext(${user.id}))::text AS locked`;
    const since = new Date(Date.now() - 10_000);
    const count = await tx.directMessage.count({
      where: { conversationId, senderId: user.id, createdAt: { gte: since } },
    });
    if (count >= 10) return { kind: 'limited' as const };
    const message = await tx.directMessage.create({
      data: { conversationId, senderId: user.id, body: parsed.data.body },
      select: { id: true, body: true, createdAt: true },
    });
    await tx.directConversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: message.createdAt },
    });
    const recipientId = participant.customerId === user.id
      ? participant.seller.userId
      : participant.customerId;
    await tx.notification.createMany({
      data: [{
        userId: recipientId,
        type: 'DIRECT_MESSAGE',
        titleFr: 'Nouveau message privé',
        titleAr: 'رسالة خاصة جديدة',
        bodyFr: `Nouveau message concernant la commande ${participant.order.orderNumber}.`,
        bodyAr: `لديك رسالة جديدة بخصوص الطلب ${participant.order.orderNumber}.`,
        href: `/messages?conversationId=${conversationId}`,
        dedupeKey: `direct-message:${message.id}`,
      }],
      skipDuplicates: true,
    });
    return { kind: 'created' as const, message };
  }, { isolationLevel: 'Serializable' }).catch(error => {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2034') {
      return { kind: 'conflict' as const };
    }
    throw error;
  });

  if (result.kind === 'limited') return NextResponse.json({ error: 'MESSAGE_RATE_LIMITED' }, { status: 429 });
  if (result.kind === 'conflict') return NextResponse.json({ error: 'MESSAGE_RETRY' }, { status: 409 });
  return NextResponse.json({ message: result.message }, {
    status: 201, headers: { 'Cache-Control': 'private, no-store' },
  });
}

export async function PATCH(request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  if (!readSchema.safeParse(body).success) {
    return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  }
  const { conversationId } = await context.params;
  const conversation = await getParticipant(conversationId, user.id);
  if (!conversation) return NextResponse.json({ error: 'CONVERSATION_NOT_FOUND' }, { status: 404 });
  const result = await prisma.directMessage.updateMany({
    where: {
      conversationId,
      senderId: { not: user.id },
      readAt: null,
    },
    data: { readAt: new Date() },
  });
  return NextResponse.json({ updated: result.count }, {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
