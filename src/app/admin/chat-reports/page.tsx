'use client';

import { useCallback, useEffect, useState } from 'react';

type Report = {
  id: string;
  reason: string;
  createdAt: string;
  reporter: { fullName: string };
  message: {
    id: string;
    body: string;
    isHidden: boolean;
    user: { fullName: string };
    stream: { id: string; titleFr: string; titleAr: string | null };
  };
};

export default function AdminChatReportsPage() {
  const [locale, setLocale] = useState<'fr' | 'ar'>('fr');
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const ar = locale === 'ar';
  const t = {
    title: ar ? 'بلاغات دردشة البث' : 'Signalements du chat en direct',
    subtitle: ar ? 'مراجعة الرسائل المبلغ عنها واتخاذ إجراء.' : 'Examiner les messages signalés et prendre une mesure.',
    refresh: ar ? 'تحديث' : 'Actualiser',
    empty: ar ? 'لا توجد بلاغات مفتوحة.' : 'Aucun signalement ouvert.',
    reportedBy: ar ? 'المبلّغ' : 'Signalé par',
    author: ar ? 'صاحب الرسالة' : 'Auteur du message',
    stream: ar ? 'البث' : 'Direct',
    hide: ar ? 'إخفاء الرسالة وإغلاق البلاغ' : 'Masquer et clôturer',
    reviewed: ar ? 'تمت المراجعة' : 'Marquer comme traité',
    dismiss: ar ? 'رفض البلاغ' : 'Rejeter le signalement',
    loading: ar ? 'جارٍ التحميل…' : 'Chargement…',
    access: ar ? 'هذه الصفحة مخصصة للمشرفين والمديرين.' : 'Accès réservé aux modérateurs et administrateurs.',
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/chat-reports', { cache: 'no-store' });
      if (response.status === 401 || response.status === 403) throw new Error('ACCESS');
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'LOAD_FAILED');
      setReports(payload.reports || []);
    } catch (cause) {
      setError(cause instanceof Error && cause.message === 'ACCESS' ? t.access : (cause instanceof Error ? cause.message : 'LOAD_FAILED'));
    } finally {
      setLoading(false);
    }
  }, [t.access]);

  useEffect(() => { void load(); }, [load]);

  async function act(reportId: string, status: 'REVIEWED' | 'DISMISSED', hideMessage: boolean) {
    const response = await fetch('/api/admin/chat-reports/' + encodeURIComponent(reportId), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, hideMessage }),
    });
    const payload = await response.json();
    if (!response.ok) {
      setError(payload.error || 'ACTION_FAILED');
      return;
    }
    setReports(current => current.filter(report => report.id !== reportId));
  }

  return (
    <main dir={ar ? 'rtl' : 'ltr'} className="min-h-screen bg-slate-950 px-4 py-7 text-white">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-5">
          <div>
            <p className="text-xs font-bold tracking-[.2em] text-amber-400">DZ LIVE MARKET · MODERATION</p>
            <h1 className="mt-2 text-2xl font-bold">{t.title}</h1>
            <p className="mt-1 text-sm text-slate-400">{t.subtitle}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setLocale(ar ? 'fr' : 'ar')} className="rounded-lg border border-slate-700 px-3 py-2 text-sm">{ar ? 'Français' : 'العربية'}</button>
            <button onClick={() => void load()} className="rounded-lg bg-amber-400 px-3 py-2 text-sm font-bold text-slate-950">{t.refresh}</button>
            <a href="/admin" className="rounded-lg border border-slate-700 px-3 py-2 text-sm">{ar ? 'لوحة الإدارة' : 'Administration'}</a>
          </div>
        </header>

        {error && <p role="alert" className="rounded-lg bg-red-950 p-3 text-sm text-red-200">{error}</p>}
        {loading && <p className="text-sm text-slate-400">{t.loading}</p>}
        {!loading && reports.length === 0 && <div className="rounded-2xl border border-dashed border-slate-700 p-10 text-center text-slate-400">{t.empty}</div>}

        <section className="space-y-4">
          {reports.map(report => (
            <article key={report.id} className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span>{t.stream}: {ar ? (report.message.stream.titleAr || report.message.stream.titleFr) : report.message.stream.titleFr}</span>
                <time>{new Date(report.createdAt).toLocaleString(ar ? 'ar-DZ' : 'fr-DZ')}</time>
              </div>
              <blockquote className="rounded-xl border border-slate-700 bg-slate-950 p-4 text-sm leading-7">{report.message.body}</blockquote>
              <div className="grid gap-2 text-xs text-slate-400 sm:grid-cols-2">
                <span>{t.author}: {report.message.user.fullName}</span>
                <span>{t.reportedBy}: {report.reporter.fullName}</span>
                <span>{ar ? 'سبب البلاغ' : 'Motif'}: {report.reason}</span>
                <span>{report.message.isHidden ? (ar ? 'الرسالة مخفية' : 'Message masqué') : (ar ? 'الرسالة ظاهرة' : 'Message visible')}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => void act(report.id, 'REVIEWED', true)} className="rounded-lg bg-red-500 px-3 py-2 text-xs font-bold text-white">{t.hide}</button>
                <button onClick={() => void act(report.id, 'REVIEWED', false)} className="rounded-lg bg-amber-400 px-3 py-2 text-xs font-bold text-slate-950">{t.reviewed}</button>
                <button onClick={() => void act(report.id, 'DISMISSED', false)} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">{t.dismiss}</button>
              </div>
            </article>
          ))}
        </section>
      </div>
    </main>
  );
}
