'use client';

import { useCallback, useEffect, useState } from 'react';

type AuditEvent = {
  id: string;
  actorId: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: unknown;
  createdAt: string;
  actor: { fullName: string; email: string } | null;
};
type AuditResponse = {
  events: AuditEvent[];
  pagination: { page: number; pageSize: number; total: number; pages: number };
};

const copy = {
  fr: {
    title: 'Journal d’audit', subtitle: 'Historique des actions administratives, vendeurs et modération',
    back: 'Tableau de bord', refresh: 'Actualiser', entity: 'Type d’entité',
    action: 'Action', all: 'Tout', filter: 'Filtrer', clear: 'Effacer',
    date: 'Date et heure', actor: 'Auteur', role: 'Rôle', target: 'Cible',
    details: 'Détails', empty: 'Aucun événement trouvé.', loading: 'Chargement…',
    error: 'Impossible de charger le journal.', access: 'Accès réservé aux administrateurs.',
    previous: 'Précédent', next: 'Suivant', page: 'Page', of: 'sur', total: 'événements',
    unknown: 'Compte supprimé ou indisponible', noDetails: 'Aucun détail supplémentaire',
    users: 'Utilisateurs', sellers: 'Vendeurs', products: 'Produits',
    orders: 'Commandes', categories: 'Catégories', delivery: 'Livraison', chat: 'Signalements du chat',
  },
  ar: {
    title: 'سجل التدقيق', subtitle: 'سجل العمليات الإدارية وعمليات البائعين والإشراف',
    back: 'لوحة التحكم', refresh: 'تحديث', entity: 'نوع الكيان',
    action: 'العملية', all: 'الكل', filter: 'تصفية', clear: 'مسح',
    date: 'التاريخ والوقت', actor: 'المنفذ', role: 'الصلاحية', target: 'العنصر المستهدف',
    details: 'التفاصيل', empty: 'لا توجد عمليات مطابقة.', loading: 'جارٍ التحميل…',
    error: 'تعذر تحميل سجل التدقيق.', access: 'هذه الصفحة متاحة للمدير فقط.',
    previous: 'السابق', next: 'التالي', page: 'صفحة', of: 'من', total: 'عملية',
    unknown: 'حساب محذوف أو غير متاح', noDetails: 'لا توجد تفاصيل إضافية',
    users: 'المستخدمون', sellers: 'البائعون', products: 'المنتجات',
    orders: 'الطلبات', categories: 'التصنيفات', delivery: 'التوصيل', chat: 'بلاغات الدردشة',
  },
};

const entityOptions = [
  ['USER', 'users'], ['SELLER', 'sellers'], ['PRODUCT', 'products'],
  ['ORDER', 'orders'], ['CATEGORY', 'categories'], ['DELIVERY_RATE', 'delivery'], ['CHAT_REPORT', 'chat'],
] as const;

function formatDate(value: string, locale: 'fr' | 'ar') {
  return new Intl.DateTimeFormat(locale === 'fr' ? 'fr-DZ' : 'ar-DZ', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Algiers',
  }).format(new Date(value));
}

function pretty(value: unknown) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  try { return JSON.stringify(value, null, 2); } catch { return String(value); }
}

export default function AdminAuditLogsPage() {
  const [locale, setLocale] = useState<'fr' | 'ar'>('fr');
  const [entityType, setEntityType] = useState('');
  const [action, setAction] = useState('');
  const [draftEntity, setDraftEntity] = useState('');
  const [draftAction, setDraftAction] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AuditResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const t = copy[locale];

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page) });
      if (entityType) params.set('entityType', entityType);
      if (action) params.set('action', action);
      const response = await fetch('/api/admin/audit-logs?' + params.toString(), { cache: 'no-store' });
      if (response.status === 401 || response.status === 403) throw new Error('ACCESS');
      if (!response.ok) throw new Error('LOAD');
      setData(await response.json() as AuditResponse);
    } catch (cause) {
      setError(cause instanceof Error && cause.message === 'ACCESS' ? t.access : t.error);
    } finally {
      setLoading(false);
    }
  }, [page, entityType, action, t.access, t.error]);

  useEffect(() => { void load(); }, [load]);

  function applyFilters() {
    setPage(1);
    setEntityType(draftEntity);
    setAction(draftAction.trim());
  }

  function clearFilters() {
    setDraftEntity('');
    setDraftAction('');
    setEntityType('');
    setAction('');
    setPage(1);
  }

  return (
    <main dir={locale === 'ar' ? 'rtl' : 'ltr'} style={{ minHeight: '100vh', background: '#0b0d12', color: '#f6f7fb', padding: '22px 14px 48px', fontFamily: 'Arial,sans-serif' }}>
      <div style={{ maxWidth: 1240, margin: '0 auto' }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14, borderBottom: '1px solid #293142', paddingBottom: 18 }}>
          <div>
            <div style={{ color: '#e7b64b', fontSize: 12, fontWeight: 800, letterSpacing: 1.5 }}>DZ LIVE MARKET · ADMIN</div>
            <h1 style={{ fontSize: 28, margin: '8px 0 5px' }}>{t.title}</h1>
            <p style={{ color: '#9299a8', margin: 0, fontSize: 13 }}>{t.subtitle}</p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button onClick={() => setLocale(locale === 'fr' ? 'ar' : 'fr')} style={buttonStyle}>{locale === 'fr' ? 'العربية' : 'Français'}</button>
            <button onClick={() => void load()} style={buttonStyle}>{t.refresh}</button>
            <a href="/admin" style={{ ...buttonStyle, textDecoration: 'none' }}>{t.back}</a>
          </div>
        </header>

        <section style={{ ...panelStyle, display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: 12, marginTop: 20 }}>
          <label style={fieldStyle}>
            <span>{t.entity}</span>
            <select value={draftEntity} onChange={event => setDraftEntity(event.target.value)} style={inputStyle}>
              <option value="">{t.all}</option>
              {entityOptions.map(([value, key]) => <option key={value} value={value}>{t[key]}</option>)}
            </select>
          </label>
          <label style={fieldStyle}>
            <span>{t.action}</span>
            <input value={draftAction} onChange={event => setDraftAction(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') applyFilters(); }} placeholder="USER_DEACTIVATED…" style={inputStyle} maxLength={80} />
          </label>
          <button onClick={applyFilters} style={{ ...buttonStyle, background: '#e7b64b', color: '#171717' }}>{t.filter}</button>
          <button onClick={clearFilters} style={buttonStyle}>{t.clear}</button>
        </section>

        {error && <div role="alert" style={{ background: '#482329', borderRadius: 10, padding: 14, marginTop: 16 }}>{error}</div>}
        {loading && <p style={{ color: '#aeb5c3', padding: 18 }}>{t.loading}</p>}

        {!loading && data && (
          <>
            <div style={{ color: '#aeb5c3', fontSize: 13, margin: '18px 2px 10px' }}>
              {data.pagination.total.toLocaleString(locale === 'fr' ? 'fr-DZ' : 'ar-DZ')} {t.total}
            </div>
            <section style={panelStyle}>
              {data.events.length === 0 ? <p style={{ color: '#9299a8' }}>{t.empty}</p> : (
                <div style={{ display: 'grid', gap: 0 }}>
                  {data.events.map(event => (
                    <article key={event.id} style={{ borderBottom: '1px solid #293142', padding: '15px 2px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,190px),1fr))', gap: 12 }}>
                      <div>
                        <div style={{ color: '#e7b64b', fontWeight: 800, overflowWrap: 'anywhere' }}>{event.action}</div>
                        <small style={mutedStyle}>{formatDate(event.createdAt, locale)}</small>
                      </div>
                      <div>
                        <strong>{t.actor}</strong>
                        <div style={mutedStyle}>{event.actor?.fullName || t.unknown}</div>
                        <small style={mutedStyle}>{event.actor?.email || event.actorId || '—'}</small>
                        <small style={mutedStyle}>{event.actorRole}</small>
                      </div>
                      <div>
                        <strong>{t.target}</strong>
                        <div style={mutedStyle}>{event.entityType}</div>
                        <div style={{ color: '#cbd2df', fontSize: 12, overflowWrap: 'anywhere' }}>{event.entityId || '—'}</div>
                      </div>
                      <div>
                        <strong>{t.details}</strong>
                        <pre style={{ color: '#aeb5c3', fontSize: 11, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: '6px 0 0', fontFamily: 'ui-monospace,monospace' }}>{pretty(event.metadata) || t.noDetails}</pre>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
            <footer style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 16 }}>
              <span style={{ color: '#9299a8', fontSize: 13 }}>{t.page} {data.pagination.page} {t.of} {Math.max(1, data.pagination.pages)}</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button disabled={page <= 1 || loading} onClick={() => setPage(value => Math.max(1, value - 1))} style={buttonStyle}>{t.previous}</button>
                <button disabled={page >= data.pagination.pages || loading} onClick={() => setPage(value => value + 1)} style={buttonStyle}>{t.next}</button>
              </div>
            </footer>
          </>
        )}
      </div>
    </main>
  );
}

const buttonStyle: React.CSSProperties = {
  border: '1px solid #394254', borderRadius: 9, padding: '10px 13px',
  background: '#202635', color: '#f6f7fb', fontWeight: 700, cursor: 'pointer',
};
const panelStyle: React.CSSProperties = {
  background: '#141821', border: '1px solid #293142', borderRadius: 13, padding: 16,
};
const fieldStyle: React.CSSProperties = { display: 'grid', gap: 6, minWidth: 190, flex: '1 1 220px', color: '#aeb5c3', fontSize: 12 };
const inputStyle: React.CSSProperties = {
  width: '100%', minHeight: 40, boxSizing: 'border-box', border: '1px solid #394254',
  borderRadius: 8, padding: '9px 10px', background: '#0e121a', color: '#f6f7fb',
};
const mutedStyle: React.CSSProperties = { color: '#9299a8', fontSize: 12, display: 'block', marginTop: 4 };
