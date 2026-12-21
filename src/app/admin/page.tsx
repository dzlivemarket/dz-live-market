'use client';

import { useCallback, useEffect, useState } from 'react';
import NotificationCenter from '@/components/notification-center';

type Overview = {
  stats: {
    users: number; activeUsers: number; sellers: number; pendingSellers: number;
    approvedSellers: number; products: number; activeProducts: number;
    streamsLive: number; orders: number; pendingOrders: number;
  };
  recentOrders: Array<{
    id: string; orderNumber: string; status: string; totalDzd: string | number;
    createdAt: string; customer: { fullName: string };
    seller: { shopNameFr: string; shopNameAr: string | null };
  }>;
  recentSellers: Array<{
    id: string; shopNameFr: string; shopNameAr: string | null; status: string;
    createdAt: string; user: { fullName: string; email: string };
    wilaya: { nameFr: string; nameAr: string };
  }>;
};

const labels = {
  fr: {
    dashboard: 'Vue générale', subtitle: 'Centre de contrôle de DZ LIVE MARKET',
    users: 'Utilisateurs', activeUsers: 'Comptes actifs', sellers: 'Vendeurs',
    pendingSellers: 'Demandes à examiner', approvedSellers: 'Vendeurs approuvés',
    products: 'Produits', activeProducts: 'Produits publiés', live: 'Directs en cours',
    orders: 'Commandes', pendingOrders: 'Commandes en attente',
    recentOrders: 'Commandes récentes', recentSellers: 'Nouveaux vendeurs',
    order: 'Commande', customer: 'Client', seller: 'Boutique', amount: 'Total',
    status: 'Statut', date: 'Date', open: 'Ouvrir', refresh: 'Actualiser',
    loading: 'Chargement des données…', error: 'Impossible de charger les données.',
    sellersPage: 'Demandes vendeurs', market: 'Voir le marché', admin: 'Administration',
    noOrders: 'Aucune commande pour le moment.', noSellers: 'Aucune demande vendeur.',
    access: 'Connectez-vous avec un compte administrateur pour accéder à cette page.',
  },
  ar: {
    dashboard: 'نظرة عامة', subtitle: 'مركز إدارة DZ LIVE MARKET',
    users: 'المستخدمون', activeUsers: 'الحسابات النشطة', sellers: 'البائعون',
    pendingSellers: 'طلبات قيد المراجعة', approvedSellers: 'البائعون المقبولون',
    products: 'المنتجات', activeProducts: 'المنتجات المنشورة', live: 'بثوث مباشرة',
    orders: 'الطلبات', pendingOrders: 'طلبات قيد الانتظار',
    recentOrders: 'أحدث الطلبات', recentSellers: 'أحدث البائعين',
    order: 'الطلب', customer: 'الزبون', seller: 'المتجر', amount: 'الإجمالي',
    status: 'الحالة', date: 'التاريخ', open: 'فتح', refresh: 'تحديث',
    loading: 'جارٍ تحميل البيانات…', error: 'تعذر تحميل البيانات.',
    sellersPage: 'طلبات البائعين', market: 'عرض السوق', admin: 'الإدارة',
    noOrders: 'لا توجد طلبات حالياً.', noSellers: 'لا توجد طلبات بائعين.',
    access: 'يرجى تسجيل الدخول بحساب مدير للوصول إلى هذه الصفحة.',
  },
};

function money(value: string | number) {
  return new Intl.NumberFormat('fr-DZ', { maximumFractionDigits: 0 }).format(Number(value)) + ' DA';
}

export default function AdminDashboardPage() {
  const [locale, setLocale] = useState<'fr' | 'ar'>('fr');
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const t = labels[locale];

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/overview', { cache: 'no-store' });
      if (response.status === 401 || response.status === 403) {
        throw new Error('ACCESS');
      }
      if (!response.ok) throw new Error('LOAD');
      setData(await response.json() as Overview);
    } catch (cause) {
      setError(cause instanceof Error && cause.message === 'ACCESS' ? t.access : t.error);
    } finally {
      setLoading(false);
    }
  }, [t.access, t.error]);

  useEffect(() => { void load(); }, [load]);

  const stats = data?.stats;
  const cards = stats ? [
    [t.users, stats.users, t.activeUsers + ': ' + stats.activeUsers],
    [t.sellers, stats.sellers, t.approvedSellers + ': ' + stats.approvedSellers],
    [t.pendingSellers, stats.pendingSellers, t.sellersPage],
    [t.products, stats.products, t.activeProducts + ': ' + stats.activeProducts],
    [t.live, stats.streamsLive, 'LIVE'],
    [t.orders, stats.orders, t.pendingOrders + ': ' + stats.pendingOrders],
  ] as const : [];

  return (
    <main dir={locale === 'ar' ? 'rtl' : 'ltr'} style={{ minHeight: '100vh', background: '#0b0d12', color: '#f6f7fb', padding: '24px 16px 50px', fontFamily: 'Arial,sans-serif' }}>
      <div style={{ maxWidth: 1240, margin: '0 auto' }}>
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14, borderBottom: '1px solid #293142', paddingBottom: 20 }}>
          <div>
            <div style={{ color: '#e7b64b', fontSize: 12, fontWeight: 800, letterSpacing: 2 }}>DZ LIVE MARKET · ADMIN</div>
            <h1 style={{ fontSize: 30, margin: '8px 0 4px' }}>{t.dashboard}</h1>
            <div style={{ color: '#9299a8', fontSize: 13 }}>{t.subtitle}</div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <NotificationCenter locale={locale} />
            <button onClick={() => setLocale(locale === 'fr' ? 'ar' : 'fr')} style={buttonStyle}>{locale === 'fr' ? 'العربية' : 'Français'}</button>
            <button onClick={() => void load()} style={buttonStyle}>{t.refresh}</button>
            <a href="/admin/sellers" style={{ ...buttonStyle, background: '#e7b64b', color: '#171717', textDecoration: 'none' }}>{t.sellersPage}</a>
            <a href="/admin/users" style={{ ...buttonStyle, textDecoration: 'none' }}>{locale === 'fr' ? 'Utilisateurs' : 'المستخدمون'}</a>
            <a href="/admin/products" style={{ ...buttonStyle, textDecoration: 'none' }}>{locale === 'fr' ? 'Produits' : 'المنتجات'}</a>
            <a href="/admin/categories" style={{ ...buttonStyle, textDecoration: 'none' }}>{locale === 'fr' ? 'Catégories' : 'التصنيفات'}</a>
            <a href="/admin/orders" style={{ ...buttonStyle, textDecoration: 'none' }}>{locale === 'fr' ? 'Commandes' : 'الطلبات'}</a>
            <a href="/admin/delivery" style={{ ...buttonStyle, textDecoration: 'none' }}>{locale === 'fr' ? 'Livraison' : 'التوصيل'}</a>
            <a href="/admin/chat-reports" style={{ ...buttonStyle, textDecoration: 'none' }}>{locale === 'fr' ? 'Modération du chat' : 'مراقبة الدردشة'}</a>
            <a href="/admin/audit-logs" style={{ ...buttonStyle, textDecoration: 'none' }}>{locale === 'fr' ? 'Journal d’audit' : 'سجل التدقيق'}</a>
            <a href="/" style={{ ...buttonStyle, textDecoration: 'none' }}>{t.market}</a>
          </div>
        </header>

        {error && <div role="alert" style={{ background: '#482329', borderRadius: 10, padding: 14, marginTop: 18 }}>{error}</div>}
        {loading && <p style={{ color: '#aeb5c3', padding: 20 }}>{t.loading}</p>}

        {stats && (
          <>
            <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,175px),1fr))', gap: 13, marginTop: 24 }}>
              {cards.map(([label, value, hint]) => (
                <article key={label} style={{ background: '#141821', border: '1px solid #293142', borderRadius: 13, padding: 18, minWidth: 0 }}>
                  <div style={{ color: '#aeb5c3', fontSize: 13 }}>{label}</div>
                  <div style={{ fontSize: 32, fontWeight: 800, color: '#e7b64b', margin: '9px 0' }}>{value.toLocaleString(locale === 'fr' ? 'fr-DZ' : 'ar-DZ')}</div>
                  <div style={{ color: '#9299a8', fontSize: 12 }}>{hint}</div>
                </article>
              ))}
            </section>

            <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,330px),1fr))', gap: 16, marginTop: 22 }}>
              <article style={panelStyle}>
                <h2 style={headingStyle}>{t.recentOrders}</h2>
                {data?.recentOrders.length ? data.recentOrders.map(order => (
                  <div key={order.id} style={rowStyle}>
                    <div style={{ minWidth: 0 }}>
                      <strong>{order.orderNumber}</strong>
                      <div style={mutedStyle}>{order.customer.fullName} · {order.seller.shopNameFr}</div>
                      <small style={mutedStyle}>{new Date(order.createdAt).toLocaleString(locale === 'fr' ? 'fr-DZ' : 'ar-DZ')}</small>
                    </div>
                    <div style={{ textAlign: locale === 'fr' ? 'right' : 'left', whiteSpace: 'nowrap' }}>
                      <strong>{money(order.totalDzd)}</strong>
                      <div style={mutedStyle}>{order.status}</div>
                    </div>
                  </div>
                )) : <p style={mutedStyle}>{t.noOrders}</p>}
              </article>

              <article style={panelStyle}>
                <h2 style={headingStyle}>{t.recentSellers}</h2>
                {data?.recentSellers.length ? data.recentSellers.map(seller => (
                  <div key={seller.id} style={rowStyle}>
                    <div style={{ minWidth: 0 }}>
                      <strong>{seller.shopNameFr}</strong>
                      <div style={mutedStyle}>{seller.user.fullName} · {seller.wilaya.nameFr}</div>
                      <small style={mutedStyle}>{seller.user.email}</small>
                    </div>
                    <strong style={{ color: seller.status === 'APPROVED' ? '#6ee7ad' : '#e7b64b', whiteSpace: 'nowrap' }}>{seller.status}</strong>
                  </div>
                )) : <p style={mutedStyle}>{t.noSellers}</p>}
                <a href="/admin/sellers" style={{ color: '#e7b64b', display: 'inline-block', marginTop: 14 }}>{t.open} →</a>
              </article>
            </section>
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
  background: '#141821', border: '1px solid #293142', borderRadius: 13, padding: 18,
};
const headingStyle: React.CSSProperties = { margin: '0 0 14px', fontSize: 18 };
const rowStyle: React.CSSProperties = {
  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
  gap: 12, padding: '12px 0', borderTop: '1px solid #293142',
};
const mutedStyle: React.CSSProperties = { color: '#9299a8', fontSize: 12, display: 'block', marginTop: 4 };
