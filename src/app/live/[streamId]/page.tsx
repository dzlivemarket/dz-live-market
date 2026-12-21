import { notFound, redirect } from 'next/navigation';
import LiveRoomClient from '@/components/live-room-client';
import LiveStreamProducts from '@/components/live-stream-products';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import NotificationCenter from '@/components/notification-center';

export const dynamic = 'force-dynamic';

type PageProps = { params: Promise<{ streamId: string }> };

export default async function LiveStreamPage({ params }: PageProps) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const { streamId } = await params;
  const stream = await prisma.liveStream.findFirst({
    where: { id: streamId, status: 'LIVE', seller: { status: 'APPROVED', user: { isActive: true } } },
    select: {
      id: true, titleFr: true, titleAr: true, viewerCount: true,
      seller: { select: { userId: true, shopNameFr: true, shopNameAr: true } },
    },
  });
  if (!stream) notFound();
  const hostMode = user.role === 'SELLER' && stream.seller.userId === user.id;

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900 dark:bg-slate-950 dark:text-white">
      <div className="mx-auto max-w-7xl space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-xs font-bold tracking-[.2em] text-amber-600">DZ LIVE MARKET</p><h1 className="mt-2 text-2xl font-bold">{user.preferredLocale === 'ar' ? (stream.titleAr || stream.titleFr) : stream.titleFr}</h1><p className="mt-1 text-sm text-slate-500">{user.preferredLocale === 'ar' ? (stream.seller.shopNameAr || stream.seller.shopNameFr) : stream.seller.shopNameFr}</p></div>
          <div className="flex items-center gap-3"><NotificationCenter locale={user.preferredLocale} /><a href={hostMode ? '/seller/live' : '/live'} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold dark:border-slate-700">{user.preferredLocale === 'ar' ? 'رجوع' : 'Retour'}</a></div>
        </header>
        <LiveRoomClient streamId={stream.id} hostMode={hostMode} moderationMode={hostMode || user.role === 'MODERATOR' || user.role === 'ADMIN'} locale={user.preferredLocale} />
        <LiveStreamProducts streamId={stream.id} hostMode={hostMode} locale={user.preferredLocale} />
      </div>
    </main>
  );
}
