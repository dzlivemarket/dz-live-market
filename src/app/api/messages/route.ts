import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const startSchema = z.object({
  orderId: z.string().trim().min(1).max(128),
  body: z.string().trim().min(1).max(2000),
}).strict();

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });

  const conversations = await prisma.directConversation.findMany({
    where: {
      OR: [
        { customerId: user.id },
        { seller: { userId: user.id } },
      ],
    },
    orderBy: { lastMessageAt: 'desc' },
    take: 100,
    select: {
      id: true, orderId: true, lastMessageAt: true,
      order: { select: { orderNumber: true, status: true } },
      customer: { select: { id: true, fullName: true } },
      seller: { select: { userId: true, shopNameFr: true, shopNameAr: true } },
      messages: {
        take: 1, orderBy: { createdAt: 'desc' },
        select: { body: true, senderId: true, createdAt: true },
      },
      _count: { select: { messages: { where: { senderId: { not: user.id }, readAt: null } } } },
    },
  });

  return NextResponse.json({
    conversations: conversations.map(item => ({
      id: item.id,
      orderId: item.orderId,
      orderNumber: item.order.orderNumber,
      orderStatus: item.order.status,
      counterpartNameFr: item.customer.id === user.id ? item.seller.shopNameFr : item.customer.fullName,
      counterpartNameAr: item.customer.id === user.id ? (item.seller.shopNameAr || item.seller.shopNameFr) : item.customer.fullName,
      lastMessage: item.messages[0] ? {
        body: item.messages[0].body,
        createdAt: item.messages[0].createdAt,
        isMine: item.messages[0].senderId === user.id,
      } : null,
      unreadCount: item._count.messages,
      lastMessageAt: item.lastMessageAt,
    })),
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });

  const body: unknown = await request.json().catch(() => null);
  const parsed = startSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });

  const order = await prisma.order.findUnique({
    where: { id: parsed.data.orderId },
    select: {
      id: true, orderNumber: true, customerId: true, sellerId: true,
      seller: { select: { userId: true, status: true, user: { select: { isActive: true } } } },
    },
  });
  if (!order || order.seller.status !== 'APPROVED' || !order.seller.user.isActive) {
    return NextResponse.json({ error: 'ORDER_NOT_AVAILABLE' }, { status: 404 });
  }
  const isCustomer = order.customerId === user.id && user.role === 'CUSTOMER';
  const isSeller = order.seller.userId === user.id && user.role === 'SELLER';
  if (!isCustomer && !isSeller) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  try {
    const conversation = await prisma.$transaction(async tx => {
      const existing = await tx.directConversation.findUnique({
        where: { orderId: order.id },
        select: { id: true, customerId: true, sellerId: true },
      });
      let conversationId: string;
      if (existing) {
        if (existing.customerId !== order.customerId || existing.sellerId !== order.sellerId) {
          throw new Error('CONVERSATION_PARTICIPANTS_MISMATCH');
        }
        conversationId = existing.id;
      } else {
        const created = await tx.directConversation.create({
          data: { orderId: order.id, customerId: order.customerId, sellerId: order.sellerId },
          select: { id: true },
        });
        conversationId = created.id;
      }

      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${conversationId}), hashtext(${user.id}))::text AS locked`;
      const recentCount = await tx.directMessage.count({
        where: {
          conversationId,
          senderId: user.id,
          createdAt: { gte: new Date(Date.now() - 10_000) },
        },
      });
      if (recentCount >= 10) throw new Error('MESSAGE_RATE_LIMITED');

      const message = await tx.directMessage.create({
        data: { conversationId, senderId: user.id, body: parsed.data.body },
        select: { id: true, body: true, createdAt: true },
      });
      await tx.directConversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: message.createdAt },
      });
      const recipientId = isCustomer ? order.seller.userId : order.customerId;
      await tx.notification.createMany({
        data: [{
          userId: recipientId,
          type: 'DIRECT_MESSAGE',
          titleFr: 'Nouveau message privé',
          titleAr: 'رسالة خاصة جديدة',
          bodyFr: `Nouveau message concernant la commande ${order.orderNumber}.`,
          bodyAr: `لديك رسالة جديدة بخصوص الطلب ${order.orderNumber}.`,
          href: `/messages?conversationId=${conversationId}`,
          dedupeKey: `direct-message:${message.id}`,
        }],
        skipDuplicates: true,
      });
      return { id: conversationId, message };
    }, { isolationLevel: 'Serializable' });

    return NextResponse.json({ conversationId: conversation.id, message: conversation.message }, {
      status: 201, headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'MESSAGE_RATE_LIMITED') {
      return NextResponse.json({ error: 'MESSAGE_RATE_LIMITED' }, { status: 429 });
    }
    if (error instanceof Error && error.message === 'CONVERSATION_PARTICIPANTS_MISMATCH') {
      return NextResponse.json({ error: 'CONVERSATION_UNAVAILABLE' }, { status: 409 });
    }
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      return NextResponse.json({ error: 'CONVERSATION_RETRY' }, { status: 409 });
    }
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2034') {
      return NextResponse.json({ error: 'CONVERSATION_RETRY' }, { status: 409 });
    }
    return NextResponse.json({ error: 'MESSAGE_SEND_FAILED' }, { status: 500 });
  }
}
