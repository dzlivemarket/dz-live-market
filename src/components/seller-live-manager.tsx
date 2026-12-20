'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';

type Stream = {
  id: string;
  titleFr: string;
  titleAr?: string | null;
  status: 'SCHEDULED' | 'LIVE' | 'ENDED' | 'CANCELLED';
  startedAt?: string | null;
  endedAt?: string | null;
  viewerCount: number;
};

export default function SellerLiveManager({ locale = 'fr' }: { locale?: 'fr' | 'ar' }) {
  const ar = locale === 'ar';
  const [streams, setStreams] = useState<Stream[]>([]);
  const [titleFr, setTitleFr] = useState('');
  const [titleAr, setTitleAr] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/seller/streams', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'LOAD_FAILED');
      setStreams(data.streams || []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'LOAD_FAILED');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function start(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/seller/streams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ titleFr, ...(titleAr.trim() ? { titleAr } : {}) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'STREAM_START_FAILED');
      window.location.assign(`/live/${data.stream.id}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'STREAM_START_FAILED');
    } finally {
      setBusy(false);
    }
  }

  async function end(streamId: string) {
    if (!window.confirm(ar ? 'هل تريد إنهاء البث؟' : 'Terminer ce direct ?')) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch(`/api/seller/streams/${streamId}`, { method: 'PATCH' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'STREAM_END_FAILED');
      setNotice(ar ? 'تم إنهاء البث.' : 'Le direct est terminé.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'STREAM_END_FAILED');
    } finally {
      setBusy(false);
    }
  }

  const input = 'mt-1 w-full rounded-xl border border-slate-300 bg-transparent px-3 py-3 text-sm outline-none focus:border-amber-500 dark:border-slate-700';
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 dark:bg-slate-950 dark:text-white" dir={ar ? 'rtl' : 'ltr'}>
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-xs font-bold tracking-[.2em] text-amber-600">DZ LIVE MARKET</p><h1 className="mt-2 text-3xl font-bold">{ar ? 'إدارة البث المباشر' : 'Gestion du direct'}</h1></div>
          <a href="/seller/dashboard" className="text-sm font-semibold text-amber-600">{ar ? 'العودة إلى لوحة البائع' : 'Retour à l’espace vendeur'}</a>
        </header>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-4 text-xl font-semibold">{ar ? 'ابدأ بثاً جديداً' : 'Démarrer un nouveau direct'}</h2>
          <form onSubmit={start} className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium">{ar ? 'عنوان البث بالفرنسية' : 'Titre du direct (français)'}<input className={input} value={titleFr} onChange={e => setTitleFr(e.target.value)} minLength={3} maxLength={120} required /></label>
            <label className="text-sm font-medium">{ar ? 'عنوان البث بالعربية' : 'Titre du direct (arabe)'}<input className={input} value={titleAr} onChange={e => setTitleAr(e.target.value)} minLength={3} maxLength={120} /></label>
            <div className="sm:col-span-2"><button disabled={busy} className="rounded-xl bg-amber-500 px-5 py-3 font-bold text-slate-950 disabled:opacity-50">{busy ? (ar ? 'جارٍ التنفيذ…' : 'Traitement…') : (ar ? 'بدء البث المباشر' : 'Lancer le direct')}</button></div>
          </form>
          <p className="mt-3 text-xs text-slate-500">{ar ? 'يتطلب البث إعداد مفاتيح LiveKit في إعدادات الخادم.' : 'Le direct nécessite la configuration des clés LiveKit côté serveur.'}</p>
        </section>

        {error && <p role="alert" className="rounded-xl bg-red-100 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>}
        {notice && <p role="status" className="rounded-xl bg-emerald-100 p-3 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{notice}</p>}

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">{ar ? 'سجل البثوث' : 'Historique des directs'}</h2>
          {streams.length === 0 ? <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-slate-700">{ar ? 'لا توجد بثوث بعد.' : 'Aucun direct pour le moment.'}</div> : streams.map(stream => (
            <article key={stream.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div><h3 className="font-semibold">{ar ? (stream.titleAr || stream.titleFr) : stream.titleFr}</h3><p className="mt-1 text-xs text-slate-500">{stream.status} · {stream.viewerCount} {ar ? 'مشاهد' : 'spectateurs'}</p></div>
              <div className="flex gap-2">
                {stream.status === 'LIVE' && <><a href={`/live/${stream.id}`} className="rounded-lg border border-amber-500 px-3 py-2 text-sm font-semibold text-amber-600">{ar ? 'فتح البث' : 'Ouvrir'}</a><button disabled={busy} onClick={() => void end(stream.id)} className="rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white">{ar ? 'إنهاء' : 'Terminer'}</button></>}
              </div>
            </article>
          ))}
        </section>
      </div>
    </main>
  );
}
