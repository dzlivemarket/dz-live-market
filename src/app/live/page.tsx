import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import NotificationCenter from '@/components/notification-center';

export const dynamic = 'force-dynamic';

export default async function LiveIndexPage() {
  const user = await getCurrentUser();
  const streams = await prisma.liveStream.findMany({
    where: { status: 'LIVE', seller: { status: 'APPROVED', user: { isActive: true } } },
    orderBy: { startedAt: 'desc' },
    take: 60,
    select: {
      id: true, titleFr: true, titleAr: true, thumbnailUrl: true, viewerCount: true, startedAt: true,
      seller: { select: { shopNameFr: true, shopNameAr: true } },
    },
  });

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 dark:bg-slate-950 dark:text-white">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-xs font-bold tracking-[.2em] text-amber-600">DZ LIVE MARKET</p><h1 className="mt-2 text-3xl font-bold">Directs en cours</h1><p className="mt-2 text-sm text-slate-500">Découvrez les vendeurs en direct et leurs produits.</p></div>
          <div className="flex items-center gap-3">{user && <NotificationCenter locale={user.preferredLocale} />}<Link href="/shop" className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold dark:border-slate-700">Retour au marché</Link></div>
        </header>
        {streams.length === 0 ? <div className="rounded-2xl border border-dashed border-slate-300 p-12 text-center text-slate-500 dark:border-slate-700">Aucun vendeur n’est en direct actuellement.</div> :
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {streams.map(stream => <Link key={stream.id} href={`/live/${stream.id}`} className="overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:-translate-y-1 hover:shadow-lg dark:border-slate-800 dark:bg-slate-900">
              <div className="relative aspect-video bg-slate-900">
                {stream.thumbnailUrl ? <img src={stream.thumbnailUrl} alt="" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-5xl text-slate-600">▶</div>}
                <span className="absolute left-3 top-3 rounded-md bg-red-600 px-2 py-1 text-xs font-bold text-white">LIVE</span>
                <span className="absolute bottom-3 right-3 rounded-md bg-black/70 px-2 py-1 text-xs text-white">{stream.viewerCount} spectateurs</span>
              </div>
              <div className="p-4"><h2 className="font-bold">{stream.titleFr}</h2><p className="mt-1 text-sm text-slate-500">{stream.seller.shopNameFr}</p></div>
            </Link>)}
          </div>}
      </div>
    </main>
  );
}
