'use client';

import { useCallback, useEffect, useState } from 'react';

type Order = {
  id: string; orderNumber: string; status: string; paymentMethod: string; paymentStatus: string;
  subtotalDzd: string | number; deliveryDzd: string | number; totalDzd: string | number;
  createdAt: string; updatedAt: string; shippingNameSnapshot: string; shippingPhoneSnapshot: string;
  shippingStreetSnapshot: string; shippingMunicipalitySnapshot: string; shippingWilayaSnapshot: string;
  customer: { fullName: string; email: string; phone: string | null };
  seller: { shopNameFr: string; shopNameAr: string | null }; _count: { items: number };
};
type PageData = { orders: Order[]; pagination: { page: number; pageSize: number; total: number; pages: number } };

const words = {
  fr: { title: 'Gestion des commandes', subtitle: 'Suivi des commandes, livraison et encaissement.', back: 'Administration', search: 'N° commande, client, boutique…', all: 'Tous les statuts', refresh: 'Actualiser', loading: 'Chargement…', empty: 'Aucune commande trouvée.', order: 'Commande', customer: 'Client', shop: 'Boutique', amount: 'Total', date: 'Date', status: 'Statut', payment: 'Paiement', details: 'Détails', update: 'Mettre à jour', close: 'Fermer', previous: 'Précédent', next: 'Suivant', page: 'Page', of: 'sur', items: 'articles', subtotal: 'Sous-total', delivery: 'Livraison', address: 'Adresse', phone: 'Téléphone', unpaid: 'Non payé', paid: 'Payé', refunded: 'Remboursé', method: 'Paiement à la livraison', pending: 'En attente', confirmed: 'Confirmée', processing: 'En préparation', shipped: 'Expédiée', delivered: 'Livrée', cancelled: 'Annulée', returned: 'Retournée', choose: 'Choisir le statut', save: 'Enregistrer', saved: 'Commande mise à jour.', error: 'Impossible de traiter la demande.', invalid: 'Transition de statut non autorisée.', payAfter: 'Le paiement ne peut être confirmé qu’après livraison.', refundAfter: 'Le remboursement exige une commande payée et retournée.' },
  ar: { title: 'إدارة الطلبات', subtitle: 'متابعة الطلبات والتوصيل والتحصيل.', back: 'الإدارة', search: 'رقم الطلب أو الزبون أو المتجر…', all: 'كل الحالات', refresh: 'تحديث', loading: 'جارٍ التحميل…', empty: 'لا توجد طلبات مطابقة.', order: 'الطلب', customer: 'الزبون', shop: 'المتجر', amount: 'الإجمالي', date: 'التاريخ', status: 'الحالة', payment: 'الدفع', details: 'التفاصيل', update: 'تحديث', close: 'إغلاق', previous: 'السابق', next: 'التالي', page: 'الصفحة', of: 'من', items: 'منتجات', subtotal: 'المجموع الفرعي', delivery: 'التوصيل', address: 'العنوان', phone: 'الهاتف', unpaid: 'غير مدفوع', paid: 'مدفوع', refunded: 'مسترجع', method: 'الدفع عند الاستلام', pending: 'قيد الانتظار', confirmed: 'مؤكد', processing: 'قيد التحضير', shipped: 'تم الشحن', delivered: 'تم التسليم', cancelled: 'ملغى', returned: 'مرتجع', choose: 'اختر الحالة', save: 'حفظ', saved: 'تم تحديث الطلب.', error: 'تعذرت معالجة الطلب.', invalid: 'انتقال الحالة غير مسموح.', payAfter: 'لا يمكن تأكيد الدفع إلا بعد التسليم.', refundAfter: 'الاسترجاع يتطلب طلباً مدفوعاً ومرتجعاً.' },
};
const statusKeys = ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED'];
const statusColor: Record<string, string> = { PENDING: '#e7b64b', CONFIRMED: '#8ab4ff', PROCESSING: '#b69cff', SHIPPED: '#70c8e8', DELIVERED: '#6ee7ad', CANCELLED: '#ff9a9a', RETURNED: '#d0a2ff' };
function money(value: string | number, locale: 'fr' | 'ar') { return new Intl.NumberFormat(locale === 'fr' ? 'fr-DZ' : 'ar-DZ', { maximumFractionDigits: 2 }).format(Number(value)) + ' دج'; }

export default function AdminOrdersPage() {
  const [locale, setLocale] = useState<'fr' | 'ar'>('fr');
  const [data, setData] = useState<PageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [pageNo, setPageNo] = useState(1);
  const [selected, setSelected] = useState<Order | null>(null);
  const [nextStatus, setNextStatus] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const t = words[locale];

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(pageNo) });
      if (q.trim()) params.set('q', q.trim());
      if (status) params.set('status', status);
      const response = await fetch('/api/admin/orders?' + params.toString(), { cache: 'no-store' });
      if (!response.ok) throw new Error();
      setData(await response.json() as PageData);
    } catch { setMessage(t.error); }
    finally { setLoading(false); }
  }, [pageNo, q, status, t.error]);
  useEffect(() => { void load(); }, [load]);

  function open(order: Order) {
    setSelected(order); setNextStatus(order.status); setPaymentStatus(order.paymentStatus); setMessage('');
  }
  async function save() {
    if (!selected) return;
    setBusy(true); setMessage('');
    const body: Record<string, string> = {};
    if (nextStatus !== selected.status) body.status = nextStatus;
    if (paymentStatus !== selected.paymentStatus) body.paymentStatus = paymentStatus;
    if (!Object.keys(body).length) { setBusy(false); return; }
    try {
      const response = await fetch('/api/admin/orders/' + selected.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) {
        if (result.error === 'INVALID_STATUS_TRANSITION') throw new Error('INVALID');
        if (result.error === 'PAYMENT_REQUIRES_DELIVERED_ORDER') throw new Error('PAYMENT');
        if (result.error === 'REFUND_REQUIRES_PAID_ORDER' || result.error === 'REFUND_REQUIRES_RETURNED_ORDER') throw new Error('REFUND');
        throw new Error('ERROR');
      }
      setMessage(t.saved); setSelected(null); await load();
    } catch (error) {
      const code = error instanceof Error ? error.message : 'ERROR';
      setMessage(code === 'INVALID' ? t.invalid : code === 'PAYMENT' ? t.payAfter : code === 'REFUND' ? t.refundAfter : t.error);
    } finally { setBusy(false); }
  }
  const statusLabel = (value: string) => t[value.toLowerCase() as keyof typeof t] || value;
  const button: React.CSSProperties = { border: '1px solid #394254', borderRadius: 8, padding: '9px 12px', background: '#202635', color: '#f6f7fb', cursor: 'pointer', fontWeight: 700 };
  const field: React.CSSProperties = { width: '100%', boxSizing: 'border-box', background: '#0d1119', color: '#f6f7fb', border: '1px solid #394254', borderRadius: 8, padding: 10, marginTop: 6 };
  return (
    <main dir={locale === 'ar' ? 'rtl' : 'ltr'} style={{ minHeight: '100vh', background: '#0b0d12', color: '#f6f7fb', padding: '24px 14px 50px', fontFamily: 'Arial,sans-serif' }}>
      <div style={{ maxWidth: 1200, margin: '0 auto' }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, borderBottom: '1px solid #293142', paddingBottom: 18 }}>
          <div><div style={{ color: '#e7b64b', fontSize: 12, fontWeight: 800 }}>DZ LIVE MARKET · ADMIN</div><h1 style={{ fontSize: 28, margin: '8px 0 4px' }}>{t.title}</h1><p style={{ color: '#9299a8', margin: 0 }}>{t.subtitle}</p></div>
          <div style={{ display: 'flex', gap: 8 }}><button style={button} onClick={() => setLocale(locale === 'fr' ? 'ar' : 'fr')}>{locale === 'fr' ? 'العربية' : 'Français'}</button><a href="/admin" style={{ ...button, textDecoration: 'none' }}>{t.back}</a></div>
        </header>
        {message && <div role="status" style={{ marginTop: 14, background: '#202635', padding: 12, borderRadius: 8 }}>{message}</div>}
        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,230px),1fr))', gap: 10, margin: '18px 0' }}>
          <input aria-label={t.search} placeholder={t.search} value={q} onChange={e => { setQ(e.target.value); setPageNo(1); }} style={field} />
          <select aria-label={t.status} value={status} onChange={e => { setStatus(e.target.value); setPageNo(1); }} style={field}><option value="">{t.all}</option>{statusKeys.map(key => <option key={key} value={key}>{statusLabel(key)}</option>)}</select>
          <button style={button} onClick={() => void load()}>{t.refresh}</button>
        </section>
        <section style={{ background: '#141821', border: '1px solid #293142', borderRadius: 12, overflow: 'hidden' }}>
          {loading ? <p style={{ padding: 18, color: '#9299a8' }}>{t.loading}</p> : !data?.orders.length ? <p style={{ padding: 18, color: '#9299a8' }}>{t.empty}</p> : data.orders.map(order => (
            <div key={order.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, padding: 15, borderBottom: '1px solid #293142' }}>
              <div style={{ minWidth: 190, flex: 1 }}><strong>{order.orderNumber}</strong><div style={{ color: '#aeb5c3', fontSize: 13, marginTop: 4 }}>{order.customer.fullName} · {order.seller.shopNameFr}</div><small style={{ color: '#9299a8' }}>{new Date(order.createdAt).toLocaleString(locale === 'fr' ? 'fr-DZ' : 'ar-DZ')} · {order._count.items} {t.items}</small></div>
              <div style={{ minWidth: 105 }}><strong>{money(order.totalDzd, locale)}</strong><div style={{ color: statusColor[order.status] || '#aeb5c3', fontSize: 12, marginTop: 5 }}>{statusLabel(order.status)}</div></div>
              <div style={{ color: '#aeb5c3', fontSize: 12 }}>{statusLabel(order.paymentStatus)}</div>
              <button style={button} onClick={() => open(order)}>{t.details}</button>
            </div>
          ))}
        </section>
        {data?.pagination && <footer style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, padding: 18, color: '#aeb5c3' }}><button style={button} disabled={pageNo <= 1} onClick={() => setPageNo(v => v - 1)}>{t.previous}</button>{t.page} {data.pagination.page} {t.of} {Math.max(1, data.pagination.pages)} · {data.pagination.total}<button style={button} disabled={pageNo >= data.pagination.pages} onClick={() => setPageNo(v => v + 1)}>{t.next}</button></footer>}
      </div>
      {selected && <div role="dialog" aria-modal="true" aria-label={t.details} style={{ position: 'fixed', inset: 0, zIndex: 50, background: '#000b', display: 'grid', placeItems: 'center', padding: 14 }} onMouseDown={e => { if (e.target === e.currentTarget) setSelected(null); }}>
        <section style={{ width: 'min(100%,650px)', maxHeight: '90vh', overflowY: 'auto', background: '#141821', border: '1px solid #394254', borderRadius: 14, padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}><h2 style={{ margin: 0 }}>{selected.orderNumber}</h2><button style={button} onClick={() => setSelected(null)}>{t.close}</button></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,220px),1fr))', gap: 12, marginTop: 16 }}>
            <div><small style={{ color: '#9299a8' }}>{t.customer}</small><p>{selected.customer.fullName}<br />{selected.customer.email}</p></div>
            <div><small style={{ color: '#9299a8' }}>{t.shop}</small><p>{selected.seller.shopNameFr}</p></div>
            <div><small style={{ color: '#9299a8' }}>{t.address}</small><p>{selected.shippingNameSnapshot}<br />{selected.shippingStreetSnapshot}<br />{selected.shippingMunicipalitySnapshot} — {selected.shippingWilayaSnapshot}</p></div>
            <div><small style={{ color: '#9299a8' }}>{t.phone}</small><p>{selected.shippingPhoneSnapshot}</p></div>
          </div>
          <div style={{ borderTop: '1px solid #293142', borderBottom: '1px solid #293142', padding: '12px 0', margin: '10px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', margin: '7px 0' }}>{t.subtotal}<strong>{money(selected.subtotalDzd, locale)}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', margin: '7px 0' }}>{t.delivery}<strong>{money(selected.deliveryDzd, locale)}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', margin: '7px 0', fontSize: 18 }}>{t.amount}<strong style={{ color: '#e7b64b' }}>{money(selected.totalDzd, locale)}</strong></div>
          </div>
          <label>{t.status}<select value={nextStatus} onChange={e => setNextStatus(e.target.value)} style={field}>{statusKeys.map(key => <option key={key} value={key}>{statusLabel(key)}</option>)}</select></label>
          <label style={{ display: 'block', marginTop: 12 }}>{t.payment}<select value={paymentStatus} onChange={e => setPaymentStatus(e.target.value)} style={field}><option value="UNPAID">{t.unpaid}</option><option value="PAID">{t.paid}</option><option value="REFUNDED">{t.refunded}</option></select></label>
          <p style={{ color: '#9299a8', fontSize: 12 }}>{t.method}: {selected.paymentMethod === 'CASH_ON_DELIVERY' ? t.method : selected.paymentMethod}</p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 18 }}><button style={button} onClick={() => setSelected(null)}>{t.close}</button><button disabled={busy} style={{ ...button, background: '#e7b64b', color: '#171717' }} onClick={() => void save()}>{t.save}</button></div>
        </section>
      </div>}
    </main>
  );
}
