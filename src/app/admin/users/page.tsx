'use client';

import { useCallback, useEffect, useState } from 'react';

type UserRow = {
  id: string; fullName: string; email: string; phone: string | null;
  role: 'CUSTOMER' | 'SELLER' | 'MODERATOR' | 'ADMIN'; isActive: boolean;
  preferredLocale: 'fr' | 'ar'; createdAt: string;
  seller: { shopNameFr: string; shopNameAr: string | null; status: string } | null;
};
type Result = { users: UserRow[]; pagination: { page: number; pages: number; total: number } };

const words = {
  fr: { title: 'Gestion des utilisateurs', subtitle: 'Comptes, rôles et accès à la plateforme', search: 'Nom, e-mail ou téléphone', all: 'Tous les rôles', customer: 'Client', seller: 'Vendeur', moderator: 'Modérateur', admin: 'Administrateur', active: 'Actifs', inactive: 'Désactivés', allStatus: 'Tous les états', enable: 'Activer', disable: 'Désactiver', created: 'Inscription', shop: 'Boutique', loading: 'Chargement…', empty: 'Aucun utilisateur trouvé.', previous: 'Précédent', next: 'Suivant', access: 'Accès réservé aux administrateurs.', error: 'Une erreur est survenue.', total: 'Utilisateurs', back: 'Administration' },
  ar: { title: 'إدارة المستخدمين', subtitle: 'الحسابات والصلاحيات والوصول إلى المنصة', search: 'الاسم أو البريد أو الهاتف', all: 'كل الأدوار', customer: 'زبون', seller: 'بائع', moderator: 'مشرف', admin: 'مدير', active: 'نشطون', inactive: 'معطلون', allStatus: 'كل الحالات', enable: 'تفعيل', disable: 'تعطيل', created: 'تاريخ التسجيل', shop: 'المتجر', loading: 'جارٍ التحميل…', empty: 'لم يتم العثور على مستخدمين.', previous: 'السابق', next: 'التالي', access: 'الوصول مخصص للمديرين فقط.', error: 'حدث خطأ.', total: 'عدد المستخدمين', back: 'الإدارة' },
};
const roleLabel = (role: UserRow['role'], t: typeof words.fr) => ({ CUSTOMER: t.customer, SELLER: t.seller, MODERATOR: t.moderator, ADMIN: t.admin })[role];

export default function AdminUsersPage() {
  const [locale, setLocale] = useState<'fr' | 'ar'>('fr');
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const t = words[locale];

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const params = new URLSearchParams({ page: String(page) });
      if (query.trim()) params.set('q', query.trim());
      if (role) params.set('role', role);
      if (status) params.set('status', status);
      const response = await fetch('/api/admin/users?' + params.toString(), { cache: 'no-store' });
      const body = await response.json() as Result & { error?: string };
      if (!response.ok) throw new Error(body.error === 'FORBIDDEN' || body.error === 'UNAUTHENTICATED' ? t.access : t.error);
      setResult(body);
    } catch (e) { setError(e instanceof Error ? e.message : t.error); }
    finally { setLoading(false); }
  }, [page, query, role, status, t.access, t.error]);

  useEffect(() => { void load(); }, [load]);

  async function toggle(user: UserRow) {
    setBusy(user.id); setError('');
    try {
      const response = await fetch('/api/admin/users/' + user.id, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !user.isActive }),
      });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error === 'CANNOT_DEACTIVATE_SELF' ? (locale === 'fr' ? 'Vous ne pouvez pas désactiver votre propre compte.' : 'لا يمكنك تعطيل حسابك بنفسك.') : t.error);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : t.error); }
    finally { setBusy(''); }
  }

  const button: React.CSSProperties = { border: '1px solid #394254', borderRadius: 8, padding: '9px 12px', background: '#202635', color: '#f6f7fb', fontWeight: 700, cursor: 'pointer' };
  return <main dir={locale === 'ar' ? 'rtl' : 'ltr'} style={{ minHeight: '100vh', background: '#0b0d12', color: '#f6f7fb', padding: '24px 14px 48px', fontFamily: 'Arial,sans-serif' }}>
    <div style={{ maxWidth: 1180, margin: '0 auto' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, borderBottom: '1px solid #293142', paddingBottom: 18 }}>
        <div><div style={{ color: '#e7b64b', fontSize: 12, fontWeight: 800, letterSpacing: 2 }}>DZ LIVE MARKET · ADMIN</div><h1 style={{ margin: '8px 0 4px', fontSize: 27 }}>{t.title}</h1><p style={{ color: '#9299a8', margin: 0 }}>{t.subtitle}</p></div>
        <div style={{ display: 'flex', gap: 8 }}><button style={button} onClick={() => setLocale(locale === 'fr' ? 'ar' : 'fr')}>{locale === 'fr' ? 'العربية' : 'Français'}</button><a href="/admin" style={{ ...button, textDecoration: 'none' }}>← {t.back}</a></div>
      </header>
      <section style={{ display: 'flex', flexWrap: 'wrap', gap: 9, margin: '20px 0', background: '#141821', border: '1px solid #293142', padding: 14, borderRadius: 12 }}>
        <input value={query} onChange={e => { setQuery(e.target.value); setPage(1); }} placeholder={t.search} style={field} />
        <select value={role} onChange={e => { setRole(e.target.value); setPage(1); }} style={field}><option value="">{t.all}</option><option value="CUSTOMER">{t.customer}</option><option value="SELLER">{t.seller}</option><option value="MODERATOR">{t.moderator}</option><option value="ADMIN">{t.admin}</option></select>
        <select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }} style={field}><option value="">{t.allStatus}</option><option value="active">{t.active}</option><option value="inactive">{t.inactive}</option></select>
        <button style={button} onClick={() => void load()}>{locale === 'fr' ? 'Actualiser' : 'تحديث'}</button>
      </section>
      {error && <p role="alert" style={{ background: '#482329', padding: 12, borderRadius: 9 }}>{error}</p>}
      <p style={{ color: '#aeb5c3' }}>{t.total}: <strong style={{ color: '#e7b64b' }}>{result?.pagination.total ?? '—'}</strong></p>
      {loading ? <p>{t.loading}</p> : !result?.users.length ? <p style={{ background: '#141821', padding: 20, borderRadius: 12 }}>{t.empty}</p> :
        <div style={{ display: 'grid', gap: 10 }}>
          {result.users.map(user => <article key={user.id} style={{ background: '#141821', border: '1px solid #293142', borderRadius: 12, padding: 15, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <div style={{ minWidth: 220, flex: '1 1 260px' }}>
              <strong style={{ fontSize: 16 }}>{user.fullName}</strong><div style={{ color: '#aeb5c3', fontSize: 13, marginTop: 4 }}>{user.email}{user.phone ? ' · ' + user.phone : ''}</div>
              {user.seller && <div style={{ color: '#e7b64b', fontSize: 12, marginTop: 5 }}>{t.shop}: {user.seller.shopNameFr} · {user.seller.status}</div>}
              <small style={{ color: '#9299a8', display: 'block', marginTop: 5 }}>{t.created}: {new Date(user.createdAt).toLocaleDateString(locale === 'fr' ? 'fr-DZ' : 'ar-DZ')}</small>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
              <span style={{ background: '#252d3c', padding: '7px 10px', borderRadius: 7, fontSize: 12 }}>{roleLabel(user.role, t)}</span>
              <span style={{ color: user.isActive ? '#6ee7ad' : '#ff929d', fontSize: 12, fontWeight: 700 }}>{user.isActive ? t.active : t.inactive}</span>
              <button disabled={busy === user.id || (user.role === 'ADMIN' && user.isActive && result.users.length === 1)} onClick={() => void toggle(user)} style={{ ...button, background: user.isActive ? '#482329' : '#174b38', opacity: busy === user.id ? .6 : 1 }}>{busy === user.id ? '…' : user.isActive ? t.disable : t.enable}</button>
            </div>
          </article>)}
        </div>}
      <footer style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 16, marginTop: 20 }}>
        <button disabled={page <= 1 || loading} style={{ ...button, opacity: page <= 1 ? .4 : 1 }} onClick={() => setPage(p => p - 1)}>{t.previous}</button>
        <span style={{ color: '#aeb5c3' }}>{page} / {Math.max(1, result?.pagination.pages || 1)}</span>
        <button disabled={loading || page >= (result?.pagination.pages || 1)} style={{ ...button, opacity: page >= (result?.pagination.pages || 1) ? .4 : 1 }} onClick={() => setPage(p => p + 1)}>{t.next}</button>
      </footer>
    </div>
  </main>;
}
const field: React.CSSProperties = { flex: '1 1 190px', minWidth: 0, border: '1px solid #394254', borderRadius: 8, padding: '10px 11px', background: '#0f131c', color: '#f6f7fb' };
