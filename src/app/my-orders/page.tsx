'use client';

import { useEffect, useState } from 'react';
import NotificationCenter from '@/components/notification-center';

type Order = {
  id: string; orderNumber: string; status: string; paymentStatus: string;
  subtotalDzd: string | number; deliveryDzd: string | number; totalDzd: string | number;
  createdAt: string; shippingNameSnapshot: string; shippingPhoneSnapshot: string;
  shippingStreetSnapshot: string; shippingMunicipalitySnapshot: string; shippingWilayaSnapshot: string;
  seller: { shopNameFr: string; shopNameAr: string | null };
  items: { productNameSnapshot: string; unitPriceDzd: string | number; quantity: number }[];
};
export default function MyOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [locale, setLocale] = useState<'fr' | 'ar'>('fr');
  const t = locale === 'fr' ? {
    title: 'Mes commandes', back: 'Marché', login: 'Connectez-vous pour consulter vos commandes.',
    loading: 'Chargement…', empty: 'Aucune commande.', seller: 'Vendeur', items: 'Articles',
    subtotal: 'Sous-total', delivery: 'Livraison', total: 'Total', payment: 'Paiement',
    cash: 'Paiement à la livraison', unpaid: 'Non payé', paid: 'Payé', status: 'Statut',
    error: 'Impossible de charger les commandes.', refresh: 'Actualiser', address: 'Adresse de livraison', progress: 'Suivi de la commande', terminal: 'Cette commande est terminée.', stages: ['En attente', 'Confirmée', 'En préparation', 'Expédiée', 'Livrée'],
    statuses: { PENDING: 'En attente', CONFIRMED: 'Confirmée', PROCESSING: 'En préparation', SHIPPED: 'Expédiée', DELIVERED: 'Livrée', CANCELLED: 'Annulée', RETURNED: 'Retournée' } as Record<string, string>,
    paymentStatuses: { UNPAID: 'Non payé', PAID: 'Payé', REFUNDED: 'Remboursé' } as Record<string, string>,
  } : {
    title: 'طلباتي', back: 'السوق', login: 'سجّل الدخول لعرض طلباتك.',
    loading: 'جارٍ التحميل…', empty: 'لا توجد طلبات.', seller: 'البائع', items: 'المنتجات',
    subtotal: 'المجموع الفرعي', delivery: 'التوصيل', total: 'الإجمالي', payment: 'الدفع',
    cash: 'الدفع عند الاستلام', unpaid: 'غير مدفوع', paid: 'مدفوع', status: 'الحالة',
    error: 'تعذر تحميل الطلبات.', refresh: 'تحديث', address: 'عنوان التوصيل', progress: 'تتبع الطلب', terminal: 'انتهى مسار هذا الطلب.', stages: ['قيد الانتظار', 'تم التأكيد', 'قيد التحضير', 'تم الشحن', 'تم التسليم'],
    statuses: { PENDING: 'قيد الانتظار', CONFIRMED: 'مؤكد', PROCESSING: 'قيد التحضير', SHIPPED: 'تم الشحن', DELIVERED: 'تم التسليم', CANCELLED: 'ملغى', RETURNED: 'مُرجع' } as Record<string, string>,
    paymentStatuses: { UNPAID: 'غير مدفوع', PAID: 'مدفوع', REFUNDED: 'تم رد المبلغ' } as Record<string, string>,
  };
  useEffect(() => {
    void fetch('/api/orders', { cache: 'no-store' }).then(async response => {
      if (response.status === 401) throw new Error('AUTH');
      if (!response.ok) throw new Error('LOAD');
      const data = await response.json() as { orders: Order[] };
      setOrders(data.orders);
    }).catch(cause => setError(cause instanceof Error && cause.message === 'AUTH' ? t.login : t.error)).finally(() => setLoading(false));
  }, [t.login, t.error]);
  async function reloadOrders() {
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/orders', { cache: 'no-store' });
      if (response.status === 401) throw new Error('AUTH');
      if (!response.ok) throw new Error('LOAD');
      const data = await response.json() as { orders: Order[] };
      setOrders(data.orders);
    } catch (cause) { setError(cause instanceof Error && cause.message === 'AUTH' ? t.login : t.error); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    const timer = window.setInterval(async () => {
      try {
        const response = await fetch('/api/orders', { cache: 'no-store' });
        if (!response.ok) return;
        const data = await response.json() as { orders: Order[] };
        setOrders(data.orders);
      } catch { /* Keep the last successfully loaded order state. */ }
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);
  const statusLabel = (status: string) => t.statuses[status] || status;
  const progressIndex = (status: string) => ({ PENDING: 0, CONFIRMED: 1, PROCESSING: 2, SHIPPED: 3, DELIVERED: 4 } as Record<string, number>)[status] ?? -1;
  const paymentLabel = (status: string) => t.paymentStatuses[status] || status;
  const money = (value: string | number) => Number(value).toLocaleString(locale === 'fr' ? 'fr-DZ' : 'ar-DZ') + (locale === 'fr' ? ' DA' : ' دج');
  return <main dir={locale === 'fr' ? 'ltr' : 'rtl'} style={{ minHeight: '100vh', background: '#0b0d12', color: '#f6f7fb', padding: '22px 14px 48px', fontFamily: 'Arial,sans-serif' }}>
    <div style={{ maxWidth: 900, margin: '0 auto' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div><div style={{ color: '#e7b64b', fontSize: 12, fontWeight: 800 }}>DZ LIVE MARKET</div><h1>{t.title}</h1></div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><NotificationCenter locale={locale} /><button onClick={() => setLocale(locale === 'fr' ? 'ar' : 'fr')} style={button}>{locale === 'fr' ? 'العربية' : 'Français'}</button><button onClick={() => void reloadOrders()} style={button}>{t.refresh}</button><a href="/shop" style={{ ...button, textDecoration: 'none' }}>{t.back}</a></div>
      </header>
      {loading ? <p>{t.loading}</p> : error ? <p role="alert" style={{ background: '#482329', padding: 12, borderRadius: 8 }}>{error} {error === t.login && <a href="/login" style={{ color: '#e7b64b' }}>{locale === 'fr' ? 'Connexion' : 'تسجيل الدخول'}</a>}</p> : orders.length === 0 ? <p>{t.empty}</p> :
        <div style={{ display: 'grid', gap: 14 }}>{orders.map(order => <article key={order.id} style={{ background: '#141821', border: '1px solid #293142', borderRadius: 12, padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', borderBottom: '1px solid #293142', paddingBottom: 10 }}>
            <div><strong>{order.orderNumber}</strong><div style={{ color: '#9299a8', fontSize: 12, marginTop: 4 }}>{new Date(order.createdAt).toLocaleString(locale === 'fr' ? 'fr-DZ' : 'ar-DZ')}</div></div>
            <strong style={{ color: '#e7b64b' }}>{statusLabel(order.status)}</strong>
          </div>
          <section aria-label={t.progress} style={{ margin: '14px 0 16px', padding: 12, borderRadius: 10, background: '#0e121a' }}>
            <div style={{ fontSize: 12, color: '#aeb5c3', marginBottom: 10 }}>{t.progress}</div>
            {progressIndex(order.status) < 0 ? <strong style={{ color: '#e7b64b', fontSize: 13 }}>{t.terminal} · {statusLabel(order.status)}</strong> : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5,minmax(0,1fr))', gap: 5 }}>
              {t.stages.map((stage, index) => <div key={stage} style={{ minWidth: 0, textAlign: 'center' }}>
                <div style={{ height: 5, borderRadius: 8, background: index <= progressIndex(order.status) ? '#e7b64b' : '#343d50', marginBottom: 7 }} />
                <span style={{ display: 'block', color: index <= progressIndex(order.status) ? '#f6f7fb' : '#7e8798', fontSize: 10, lineHeight: 1.35, overflowWrap: 'anywhere' }}>{stage}</span>
              </div>)}
            </div>}
          </section>
          <p style={{ color: '#aeb5c3', fontSize: 13 }}>{t.seller}: {locale === 'fr' ? order.seller.shopNameFr : order.seller.shopNameAr || order.seller.shopNameFr} · {t.payment}: {t.cash} ({paymentLabel(order.paymentStatus)})</p>
          <div style={{ color: '#9299a8', fontSize: 13, margin: '10px 0' }}>{t.address}: {order.shippingNameSnapshot} · {order.shippingPhoneSnapshot}<br />{order.shippingStreetSnapshot} · {order.shippingMunicipalitySnapshot} · {order.shippingWilayaSnapshot}</div>
          <div style={{ margin: '10px 0' }}><a href={'/messages?orderId=' + encodeURIComponent(order.id)} style={{ color: '#e7b64b', textDecoration: 'none', fontWeight: 700 }}>{locale === 'fr' ? 'Contacter le vendeur' : 'مراسلة البائع'}</a></div>\n          <div style={{ display: 'grid', gap: 6 }}>{order.items.map((item, i) => <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13 }}><span>{item.productNameSnapshot} × {item.quantity}</span><span>{money(Number(item.unitPriceDzd) * item.quantity)}</span></div>)}</div>
          <div style={{ borderTop: '1px solid #293142', marginTop: 12, paddingTop: 10, display: 'grid', gap: 5, fontSize: 13 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{t.subtotal}</span><span>{money(order.subtotalDzd)}</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{t.delivery}</span><span>{money(order.deliveryDzd)}</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, color: '#e7b64b' }}><span>{t.total}</span><span>{money(order.totalDzd)}</span></div>
          </div>
        </article>)}</div>}
    </div>
  </main>;
}
const button: React.CSSProperties = { border: '1px solid #394254', borderRadius: 8, padding: '9px 12px', background: '#202635', color: '#f6f7fb', cursor: 'pointer', fontWeight: 700 };
