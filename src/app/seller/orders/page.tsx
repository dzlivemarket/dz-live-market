'use client';

import { useCallback, useEffect, useState } from 'react';
import NotificationCenter from '@/components/notification-center';

type OrderItem = {
  id: string;
  productNameSnapshot: string;
  unitPriceDzd: string | number;
  quantity: number;
};
type Order = {
  id: string;
  orderNumber: string;
  status: 'PENDING' | 'CONFIRMED' | 'PROCESSING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED' | 'RETURNED';
  paymentMethod: string;
  paymentStatus: string;
  subtotalDzd: string | number;
  deliveryDzd: string | number;
  totalDzd: string | number;
  createdAt: string;
  shippingNameSnapshot: string;
  shippingPhoneSnapshot: string;
  shippingStreetSnapshot: string;
  shippingMunicipalitySnapshot: string;
  shippingWilayaSnapshot: string;
  shippingPostalCodeSnapshot?: string | null;
  items: OrderItem[];
};
type ApiResponse = { orders?: Order[]; pagination?: { page: number; pages: number; total: number }; error?: string };

const statuses = ['ALL', 'PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED'] as const;
type FilterStatus = typeof statuses[number];

const labels = {
  fr: {
    title: 'Commandes de la boutique', subtitle: 'Suivez et préparez les commandes de vos clients.',
    back: 'Espace vendeur', market: 'Marché', search: 'N° commande, client ou téléphone…',
    all: 'Tous les statuts', loading: 'Chargement des commandes…', empty: 'Aucune commande trouvée.',
    retry: 'Réessayer', previous: 'Précédent', next: 'Suivant', page: 'Page',
    customer: 'Client', phone: 'Téléphone', address: 'Adresse de livraison', items: 'Articles',
    subtotal: 'Sous-total', delivery: 'Livraison', total: 'Total', payment: 'Paiement',
    unpaid: 'Non payé', paid: 'Payé', refunded: 'Remboursé', cod: 'Paiement à la livraison',
    confirm: 'Confirmer', process: 'Commencer la préparation', ship: 'Marquer expédiée',
    saving: 'Mise à jour…', error: 'Impossible de charger les commandes.',
    updateError: 'Impossible de modifier cette commande.', updated: 'Statut mis à jour.',
    date: 'Date', postal: 'Code postal',
    status: { PENDING: 'En attente', CONFIRMED: 'Confirmée', PROCESSING: 'En préparation', SHIPPED: 'Expédiée', DELIVERED: 'Livrée', CANCELLED: 'Annulée', RETURNED: 'Retournée' } as Record<string, string>,
  },
  ar: {
    title: 'طلبات المتجر', subtitle: 'تابع طلبات زبائنك وجهّزها للشحن.',
    back: 'مساحة البائع', market: 'السوق', search: 'رقم الطلب أو اسم الزبون أو الهاتف…',
    all: 'كل الحالات', loading: 'جارٍ تحميل الطلبات…', empty: 'لا توجد طلبات مطابقة.',
    retry: 'إعادة المحاولة', previous: 'السابق', next: 'التالي', page: 'صفحة',
    customer: 'الزبون', phone: 'الهاتف', address: 'عنوان التوصيل', items: 'المنتجات',
    subtotal: 'المجموع الفرعي', delivery: 'التوصيل', total: 'الإجمالي', payment: 'الدفع',
    unpaid: 'غير مدفوع', paid: 'مدفوع', refunded: 'مسترجع', cod: 'الدفع عند الاستلام',
    confirm: 'تأكيد الطلب', process: 'بدء التحضير', ship: 'تأكيد الشحن',
    saving: 'جارٍ التحديث…', error: 'تعذر تحميل الطلبات.',
    updateError: 'تعذر تحديث الطلب.', updated: 'تم تحديث حالة الطلب.',
    date: 'التاريخ', postal: 'الرمز البريدي',
    status: { PENDING: 'قيد الانتظار', CONFIRMED: 'مؤكد', PROCESSING: 'قيد التحضير', SHIPPED: 'تم الشحن', DELIVERED: 'تم التسليم', CANCELLED: 'ملغى', RETURNED: 'مرتجع' } as Record<string, string>,
  },
};

const panel: React.CSSProperties = { background: '#141821', border: '1px solid #293142', borderRadius: 15, padding: 17 };
const button: React.CSSProperties = { border: 0, borderRadius: 9, padding: '9px 13px', fontWeight: 700, cursor: 'pointer' };

function money(value: string | number) {
  return Number(value).toLocaleString('fr-DZ', { maximumFractionDigits: 2 }) + ' دج';
}

export default function SellerOrdersPage() {
  const [locale, setLocale] = useState<'fr' | 'ar'>('fr');
  const t = labels[locale];
  const [orders, setOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState<FilterStatus>('ALL');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page) });
      if (filter !== 'ALL') params.set('status', filter);
      if (query.trim()) params.set('q', query.trim());
      const response = await fetch('/api/seller/orders?' + params.toString(), { cache: 'no-store' });
      const data = await response.json() as ApiResponse;
      if (!response.ok) throw new Error(data.error || 'LOAD_FAILED');
      setOrders(data.orders || []);
      setPages(data.pagination?.pages || 1);
      setTotal(data.pagination?.total || 0);
    } catch {
      setError(t.error);
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [page, filter, query, t.error]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { void load(false); }, 20000);
    return () => window.clearInterval(timer);
  }, [load]);

  async function changeStatus(order: Order, status: 'CONFIRMED' | 'PROCESSING' | 'SHIPPED') {
    setBusyId(order.id);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/seller/orders/' + encodeURIComponent(order.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || 'UPDATE_FAILED');
      setNotice(t.updated);
      await load();
    } catch {
      setError(t.updateError);
    } finally {
      setBusyId('');
    }
  }

  function nextAction(order: Order) {
    if (order.status === 'PENDING') return { status: 'CONFIRMED' as const, label: t.confirm };
    if (order.status === 'CONFIRMED') return { status: 'PROCESSING' as const, label: t.process };
    if (order.status === 'PROCESSING') return { status: 'SHIPPED' as const, label: t.ship };
    return null;
  }

  return (
    <main dir={locale === 'ar' ? 'rtl' : 'ltr'} style={{ minHeight: '100vh', background: '#0b0d12', color: '#f6f7fb', padding: '24px 14px', fontFamily: 'Arial,sans-serif' }}>
      <div style={{ maxWidth: 1120, margin: '0 auto' }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 22 }}>
          <div>
            <div style={{ color: '#e7b64b', fontWeight: 800, letterSpacing: 2, fontSize: 12 }}>DZ LIVE MARKET</div>
            <h1 style={{ margin: '7px 0 4px', fontSize: 27 }}>{t.title}</h1>
            <div style={{ color: '#9299a8', fontSize: 14 }}>{t.subtitle}</div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <NotificationCenter locale={locale} />
            <button onClick={() => setLocale(v => v === 'fr' ? 'ar' : 'fr')} style={{ ...button, background: '#252c3a', color: 'white' }}>{locale === 'fr' ? 'العربية' : 'Français'}</button>
            <a href="/seller/dashboard" style={{ color: '#e7b64b', textDecoration: 'none' }}>{t.back}</a>
          </div>
        </header>

        <section style={{ ...panel, marginBottom: 16 }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
            <strong>{total} {locale === 'fr' ? 'commande(s)' : 'طلب'}</strong>
            <input value={query} onChange={e => { setQuery(e.target.value); setPage(1); }} placeholder={t.search} aria-label={t.search} style={{ flex: '1 1 240px', maxWidth: 440, minWidth: 0, background: '#0b0f17', color: 'white', border: '1px solid #343d50', borderRadius: 9, padding: 11 }} />
            <select value={filter} onChange={e => { setFilter(e.target.value as FilterStatus); setPage(1); }} aria-label={t.all} style={{ background: '#0b0f17', color: 'white', border: '1px solid #343d50', borderRadius: 9, padding: 11, maxWidth: '100%' }}>
              {statuses.map(s => <option key={s} value={s}>{s === 'ALL' ? t.all : t.status[s]}</option>)}
            </select>
          </div>
        </section>

        {error && <p role="alert" style={{ background: '#482329', color: '#ffdce0', padding: 12, borderRadius: 9 }}>{error} <button onClick={() => void load()} style={{ ...button, marginInlineStart: 8 }}>{t.retry}</button></p>}
        {notice && <p role="status" style={{ background: '#203b31', color: '#d2f7e5', padding: 12, borderRadius: 9 }}>{notice}</p>}
        {loading ? <p style={{ color: '#9299a8', padding: 20 }}>{t.loading}</p> : orders.length === 0 ? <div style={panel}>{t.empty}</div> : (
          <div style={{ display: 'grid', gap: 14 }}>
            {orders.map(order => {
              const action = nextAction(order);
              return <article key={order.id} style={panel}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', borderBottom: '1px solid #293142', paddingBottom: 12, marginBottom: 14 }}>
                  <div><strong style={{ color: '#e7b64b', fontSize: 17 }}>{order.orderNumber}</strong><div style={{ color: '#9299a8', fontSize: 12, marginTop: 5 }}>{t.date}: {new Date(order.createdAt).toLocaleString(locale === 'fr' ? 'fr-DZ' : 'ar-DZ')}</div></div>
                  <span style={{ background: '#252c3a', borderRadius: 20, padding: '6px 11px', fontSize: 13, alignSelf: 'start' }}>{t.status[order.status]}</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(210px,1fr))', gap: 14 }}>
                  <div>
                    <strong>{t.customer}</strong>
                    <p style={{ margin: '7px 0 4px' }}>{order.shippingNameSnapshot}</p>
                    <p style={{ color: '#b4bac6', margin: 0, direction: 'ltr', textAlign: locale === 'ar' ? 'right' : 'left' }}>{order.shippingPhoneSnapshot}</p>
                  </div>
                  <div>
                    <strong>{t.address}</strong>
                    <p style={{ color: '#b4bac6', lineHeight: 1.6, margin: '7px 0' }}>{order.shippingStreetSnapshot}<br />{order.shippingMunicipalitySnapshot}، {order.shippingWilayaSnapshot}{order.shippingPostalCodeSnapshot ? ' · ' + order.shippingPostalCodeSnapshot : ''}</p>
                  </div>
                  <div>
                    <strong>{t.payment}</strong>
                    <p style={{ margin: '7px 0 4px' }}>{t.cod}</p>
                    <p style={{ color: '#b4bac6', margin: 0 }}>{order.paymentStatus === 'PAID' ? t.paid : order.paymentStatus === 'REFUNDED' ? t.refunded : t.unpaid}</p>
                  </div>
                </div>
                <div style={{ marginTop: 16 }}>
                  <strong>{t.items}</strong>
                  <div style={{ display: 'grid', gap: 7, marginTop: 8 }}>
                    {order.items.map(item => <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, background: '#0e121a', borderRadius: 8, padding: '9px 11px' }}>
                      <span>{item.productNameSnapshot} × {item.quantity}</span>
                      <strong style={{ whiteSpace: 'nowrap' }}>{money(Number(item.unitPriceDzd) * item.quantity)}</strong>
                    </div>)}
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, flexWrap: 'wrap', marginTop: 15, color: '#b4bac6', fontSize: 14 }}>
                  <span>{t.subtotal}: {money(order.subtotalDzd)}</span>
                  <span>{t.delivery}: {money(order.deliveryDzd)}</span>
                  <strong style={{ color: '#e7b64b' }}>{t.total}: {money(order.totalDzd)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}><a href={'/messages?orderId=' + encodeURIComponent(order.id)} style={{ color: '#e7b64b', textDecoration: 'none', fontWeight: 700 }}>{locale === 'fr' ? 'Écrire au client' : 'مراسلة الزبون'}</a></div>\n                {action && <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
                  <button disabled={busyId === order.id} onClick={() => void changeStatus(order, action.status)} style={{ ...button, background: '#e7b64b', color: '#171717', opacity: busyId === order.id ? 0.65 : 1 }}>
                    {busyId === order.id ? t.saving : action.label}
                  </button>
                </div>}
              </article>;
            })}
          </div>
        )}

        {!loading && pages > 1 && <nav aria-label="Pagination" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 14, marginTop: 20 }}>
          <button disabled={page <= 1} onClick={() => setPage(v => Math.max(1, v - 1))} style={{ ...button, background: '#252c3a', color: 'white', opacity: page <= 1 ? 0.45 : 1 }}>{t.previous}</button>
          <span style={{ color: '#b4bac6' }}>{t.page} {page} / {pages}</span>
          <button disabled={page >= pages} onClick={() => setPage(v => Math.min(pages, v + 1))} style={{ ...button, background: '#252c3a', color: 'white', opacity: page >= pages ? 0.45 : 1 }}>{t.next}</button>
        </nav>}
      </div>
    </main>
  );
}
