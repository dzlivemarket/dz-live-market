'use client';

import { useCallback, useEffect, useState } from 'react';

type Product = {
  id: string;
  nameFr: string;
  nameAr?: string | null;
  priceDzd: string | number;
  stock: number;
  images?: { url: string }[];
};

type Props = { streamId: string; hostMode?: boolean; locale?: 'fr' | 'ar' };

export default function LiveStreamProducts({ streamId, hostMode = false, locale = 'fr' }: Props) {
  const ar = locale === 'ar';
  const [pinned, setPinned] = useState<Product[]>([]);
  const [sellerProducts, setSellerProducts] = useState<Product[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const loadPinned = useCallback(async () => {
    const response = await fetch(`/api/streams/${encodeURIComponent(streamId)}/products`, { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'PRODUCTS_LOAD_FAILED');
    setPinned(data.products || []);
  }, [streamId]);

  const loadSellerProducts = useCallback(async () => {
    if (!hostMode) return;
    const response = await fetch('/api/seller/products', { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'SELLER_PRODUCTS_LOAD_FAILED');
    setSellerProducts((data.products || []).filter((product: Product & { status?: string }) => product.status === 'ACTIVE' && product.stock > 0));
  }, [hostMode]);

  useEffect(() => {
    void Promise.all([loadPinned(), loadSellerProducts()]).catch(cause => setError(cause instanceof Error ? cause.message : 'LOAD_FAILED'));
    const interval = window.setInterval(() => { void loadPinned().catch(() => undefined); }, 8000);
    return () => window.clearInterval(interval);
  }, [loadPinned, loadSellerProducts]);

  async function pinProduct() {
    if (!selectedId || busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetch(`/api/seller/streams/${encodeURIComponent(streamId)}/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: selectedId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error === 'STREAM_PRODUCT_PIN_LIMIT'
        ? (ar ? 'يمكنك عرض 12 منتجاً كحد أقصى في البث.' : 'Vous pouvez épingler au maximum 12 produits par direct.')
        : (data.error || 'PIN_FAILED'));
      await loadPinned();
      setSelectedId('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'PIN_FAILED');
    } finally {
      setBusy(false);
    }
  }

  async function unpinProduct(productId: string) {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetch(`/api/seller/streams/${encodeURIComponent(streamId)}/products`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'UNPIN_FAILED');
      await loadPinned();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'UNPIN_FAILED');
    } finally {
      setBusy(false);
    }
  }

  const title = (product: Product) => ar ? (product.nameAr || product.nameFr) : product.nameFr;
  const pinLimitReached = pinned.length >= 12;
  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900" dir={ar ? 'rtl' : 'ltr'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="text-xl font-bold">{ar ? 'منتجات البث' : 'Produits du direct'}</h2><p className="mt-1 text-sm text-slate-500">{ar ? 'المنتجات التي يعرضها البائع أثناء البث.' : 'Les produits présentés pendant le direct.'}</p></div>
        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900 dark:bg-amber-950 dark:text-amber-200">{pinned.length}/12 {ar ? 'منتج' : 'produits'}</span>
      </div>

      {hostMode && <div className="flex flex-col gap-2 sm:flex-row">
        <select value={selectedId} onChange={event => setSelectedId(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-transparent px-3 py-3 text-sm dark:border-slate-700">
          <option value="">{ar ? 'اختر منتجاً لإظهاره' : 'Choisir un produit à épingler'}</option>
          {sellerProducts.filter(product => !pinned.some(item => item.id === product.id)).map(product => <option key={product.id} value={product.id}>{title(product)} — {Number(product.priceDzd).toLocaleString(ar ? 'ar-DZ' : 'fr-DZ')} DZD</option>)}
        </select>
        <button type="button" disabled={!selectedId || busy || pinLimitReached} onClick={() => void pinProduct()} className="rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-slate-950 disabled:opacity-50">{ar ? 'إظهار في البث' : 'Épingler au direct'}</button>
      </div>}
      {hostMode && pinLimitReached && <p className="text-xs text-amber-700 dark:text-amber-300">{ar ? 'وصلت إلى الحد الأقصى: 12 منتجاً في البث.' : 'Limite atteinte : 12 produits maximum par direct.'}</p>}

      {error && <p role="alert" className="rounded-lg bg-red-100 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>}
      {pinned.length === 0 ? <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 dark:border-slate-700">{ar ? 'لم يتم عرض أي منتج بعد.' : 'Aucun produit présenté pour le moment.'}</p> :
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {pinned.map(product => <article key={product.id} className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
            <div className="aspect-[16/10] bg-slate-100 dark:bg-slate-800">
              {product.images?.[0]?.url ? <img src={product.images[0].url} alt={title(product)} className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-3xl text-slate-400">◇</div>}
            </div>
            <div className="space-y-2 p-3">
              <h3 className="font-semibold">{title(product)}</h3>
              <div className="flex items-center justify-between gap-2"><strong className="text-amber-600">{Number(product.priceDzd).toLocaleString(ar ? 'ar-DZ' : 'fr-DZ')} دج</strong><span className="text-xs text-slate-500">{product.stock} {ar ? 'متوفر' : 'en stock'}</span></div>
              <div className="flex flex-wrap gap-2">
                <a href={`/shop?productId=${encodeURIComponent(product.id)}`} className="flex-1 rounded-lg bg-amber-500 px-3 py-2 text-center text-sm font-bold text-slate-950">{ar ? 'عرض وشراء' : 'Voir et acheter'}</a>
                {hostMode && <button type="button" disabled={busy} onClick={() => void unpinProduct(product.id)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700">{ar ? 'إزالة' : 'Retirer'}</button>}
              </div>
            </div>
          </article>)}
        </div>}
    </section>
  );
}
