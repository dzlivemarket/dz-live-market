import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ streamId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'UNAUTHENTICATED' }, {
      status: 401,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  }

  const { streamId } = await context.params;
  const stream = await prisma.liveStream.findUnique({
    where: { id: streamId },
    select: {
      status: true,
      seller: {
        select: {
          status: true,
          user: { select: { isActive: true } },
        },
      },
    },
  });

  if (!stream) {
    return NextResponse.json({ error: 'LIVE_STREAM_NOT_FOUND' }, {
      status: 404,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  }

  const status = stream.status === 'LIVE' &&
    stream.seller.status === 'APPROVED' &&
    stream.seller.user.isActive
      ? 'LIVE'
      : 'ENDED';

  return NextResponse.json({ status }, {
    headers: { 'Cache-Control': 'private, no-store', 'Pragma': 'no-cache' },
  });
}
