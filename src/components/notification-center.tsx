'use client';

import { useCallback, useEffect, useState } from 'react';

type NotificationItem = {
  id: string;
  type: string;
  titleFr: string;
  titleAr: string;
  bodyFr: string;
  bodyAr: string;
  href: string;
  readAt: string | null;
  createdAt: string;
};

type Props = { locale: 'fr' | 'ar' };

export default function NotificationCenter({ locale }: Props) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true);
    try {
      const response = await fetch('/api/notifications', { cache: 'no-store' });
      if (response.status === 401) {
        setItems([]);
        setUnread(0);
        return;
      }
      if (!response.ok) throw new Error('LOAD_FAILED');
      const data = await response.json() as { notifications: NotificationItem[]; unreadCount: number };
      setItems(data.notifications || []);
      setUnread(data.unreadCount || 0);
      setError('');
    } catch {
      setError(locale === 'fr' ? 'Notifications indisponibles.' : 'تعذر تحميل الإشعارات.');
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [locale]);

  useEffect(() => {
    void load(true);
    const timer = window.setInterval(() => { void load(); }, 30000);
    return () => window.clearInterval(timer);
  }, [load]);

  async function markRead(ids?: string[]) {
    try {
      const response = await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ids ? { ids } : { markAll: true }),
      });
      if (!response.ok) throw new Error('UPDATE_FAILED');
      setItems(current => current.map(item => !ids || ids.includes(item.id)
        ? { ...item, readAt: item.readAt || new Date().toISOString() }
        : item));
      setUnread(current => Math.max(0, current - (ids ? items.filter(item => ids.includes(item.id) && !item.readAt).length : current)));
    } catch {
      setError(locale === 'fr' ? 'Impossible de modifier les notifications.' : 'تعذر تحديث الإشعارات.');
    }
  }

  const ar = locale === 'ar';
  return <div style={{ position: 'relative' }}>
    <button type="button" aria-expanded={open} aria-label={ar ? 'الإشعارات' : 'Notifications'} onClick={() => setOpen(value => !value)}
      style={{ border: '1px solid #394254', borderRadius: 9, padding: '9px 12px', background: '#202635', color: '#f6f7fb', cursor: 'pointer', fontWeight: 700 }}>
      {ar ? 'الإشعارات' : 'Notifications'}{unread > 0 ? ' · ' + Math.min(unread, 99) : ''}
    </button>
    {open && <section dir={ar ? 'rtl' : 'ltr'} aria-label={ar ? 'مركز الإشعارات' : 'Centre de notifications'}
      style={{ position: 'absolute', zIndex: 50, top: 'calc(100% + 8px)', insetInlineEnd: 0, width: 'min( min(90vw, 380px), 380px)', maxHeight: 440, overflowY: 'auto', background: '#141821', border: '1px solid #394254', borderRadius: 12, padding: 12, boxShadow: '0 12px 36px #0009' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
        <strong>{ar ? 'مركز الإشعارات' : 'Centre de notifications'}</strong>
        <button type="button" disabled={unread === 0} onClick={() => void markRead()} style={{ border: 0, background: 'transparent', color: '#e7b64b', cursor: unread ? 'pointer' : 'default', fontSize: 12 }}>
          {ar ? 'قراءة الكل' : 'Tout lire'}
        </button>
      </div>
      {loading ? <p>{ar ? 'جارٍ التحميل…' : 'Chargement…'}</p> : error ? <p role="alert" style={{ color: '#ffb4bd', fontSize: 13 }}>{error}</p> : items.length === 0 ? <p style={{ color: '#aeb5c3', fontSize: 13 }}>{ar ? 'لا توجد إشعارات.' : 'Aucune notification.'}</p> :
        <div style={{ display: 'grid', gap: 7 }}>
          {items.map(item => <a key={item.id} href={item.href} onClick={() => { if (!item.readAt) void markRead([item.id]); }}
            style={{ display: 'block', textDecoration: 'none', color: '#f6f7fb', background: item.readAt ? '#0e121a' : '#252c3a', borderRadius: 9, padding: 10, borderInlineStart: item.readAt ? '3px solid #394254' : '3px solid #e7b64b' }}>
            <strong style={{ display: 'block', fontSize: 13 }}>{ar ? item.titleAr : item.titleFr}</strong>
            <span style={{ display: 'block', color: '#b4bac6', fontSize: 12, lineHeight: 1.5, marginTop: 4 }}>{ar ? item.bodyAr : item.bodyFr}</span>
            <small style={{ color: '#9299a8', display: 'block', marginTop: 5 }}>{new Date(item.createdAt).toLocaleString(ar ? 'ar-DZ' : 'fr-DZ')}</small>
          </a>)}
        </div>}
    </section>}
  </div>;
}
