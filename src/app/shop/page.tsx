'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type Product = {
  id: string; nameFr: string; nameAr: string | null; descriptionFr: string | null; descriptionAr: string | null;
  priceDzd: string; stock: number; images: { url: string; altFr: string | null; altAr: string | null }[];
  seller: { id: string; shopNameFr: string; shopNameAr: string | null }; category: { nameFr: string; nameAr: string };
};
type Wilaya = { code: string; nameFr: string; nameAr: string };
type Municipality = { code: string; nameFr: string; nameAr: string };
type Quote = { available: boolean; feeDzd?: string; minDays?: number; maxDays?: number };
type CartLine = { productId: string; quantity: number };
const copy = {
  fr: {
    title: 'Le marché en direct', subtitle: 'Découvrez les produits des vendeurs algériens.',
    search: 'Rechercher un produit', add: 'Ajouter au panier', cart: 'Votre panier', empty: 'Votre panier est vide.',
    qty: 'Quantité', subtotal: 'Sous-total produits', delivery: 'Livraison estimée', total: 'Total estimé',
    checkout: 'Confirmer la commande', name: 'Nom complet', phone: 'Téléphone', street: 'Adresse détaillée',
    wilaya: 'Wilaya', municipality: 'Commune', postal: 'Code postal (facultatif)',
    loading: 'Chargement…', noProducts: 'Aucun produit disponible pour le moment.',
    noDelivery: 'La livraison n’est pas encore disponible dans cette commune.',
    deliveryDays: 'Délai estimé', login: 'Connectez-vous pour commander', loginLink: 'Se connecter',
    success: 'Commande créée avec succès.', failed: 'La commande n’a pas pu être créée.',
    insufficient: 'Stock insuffisant ou produit indisponible.', deliveryError: 'Zone de livraison non desservie.',
    back: 'Retour au marché', orders: 'Mes commandes', working: 'Traitement…',
  },
  ar: {
    title: 'السوق المباشر', subtitle: 'اكتشف منتجات البائعين الجزائريين.',
    search: 'ابحث عن منتج', add: 'أضف إلى السلة', cart: 'سلتك', empty: 'سلتك فارغة.',
    qty: 'الكمية', subtotal: 'مجموع المنتجات', delivery: 'رسوم التوصيل المقدرة', total: 'الإجمالي التقديري',
    checkout: 'تأكيد الطلب', name: 'الاسم الكامل', phone: 'رقم الهاتف', street: 'العنوان بالتفصيل',
    wilaya: 'الولاية', municipality: 'البلدية', postal: 'الرمز البريدي (اختياري)',
    loading: 'جارٍ التحميل…', noProducts: 'لا توجد منتجات متاحة حالياً.',
    noDelivery: 'التوصيل غير متاح حالياً في هذه البلدية.',
    deliveryDays: 'مدة التوصيل المقدرة', login: 'سجّل الدخول لإتمام الطلب', loginLink: 'تسجيل الدخول',
    success: 'تم إنشاء الطلب بنجاح.', failed: 'تعذر إنشاء الطلب.',
    insufficient: 'المخزون غير كافٍ أو المنتج غير متاح.', deliveryError: 'منطقة التوصيل غير مدعومة.',
    back: 'العودة إلى السوق', orders: 'طلباتي', working: 'جارٍ التنفيذ…',
  },
};

export default function ShopPage() {
  const [locale, setLocale] = useState<'fr' | 'ar'>('fr');
  const [products, setProducts] = useState<Product[]>([]);
  const [wilayas, setWilayas] = useState<Wilaya[]>([]);
  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartLoaded, setCartLoaded] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [wilayaCode, setWilayaCode] = useState('');
  const [municipalityCode, setMunicipalityCode] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [address, setAddress] = useState({ fullName: '', phone: '', street: '', postalCode: '' });
  const handledProductLink = useRef(false);
  const t = copy[locale];

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      const linkedProductId = new URLSearchParams(window.location.search).get('productId');
      if (linkedProductId) params.set('productId', linkedProductId);
      const response = await fetch('/api/products?' + params.toString(), { cache: 'no-store' });
      if (!response.ok) throw new Error('PRODUCTS');
      const data = await response.json() as { products: Product[] };
      setProducts(data.products);
    } catch { setMessage(t.failed); }
    finally { setLoading(false); }
  }, [query, t.failed]);

  useEffect(() => { void loadProducts(); }, [loadProducts]);
  useEffect(() => {
    try {
      const stored = localStorage.getItem('dzlm_cart_v1');
      if (stored) {
        const parsed: unknown = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          setCart(parsed.filter((line): line is CartLine =>
            line && typeof line.productId === 'string' &&
            Number.isInteger(line.quantity) && line.quantity > 0 && line.quantity <= 50
          ));
        }
      }
    } catch {
      localStorage.removeItem('dzlm_cart_v1');
    } finally {
      setCartLoaded(true);
    }
  }, []);
  useEffect(() => {
    if (cartLoaded) localStorage.setItem('dzlm_cart_v1', JSON.stringify(cart));
  }, [cart, cartLoaded]);
  useEffect(() => {
    void fetch('/api/wilayas?locale=fr').then(r => r.json()).then((d: { wilayas?: Wilaya[] }) => setWilayas(d.wilayas || [])).catch(() => undefined);
    void fetch('/api/auth/me', { cache: 'no-store' }).then(r => setAuthenticated(r.ok)).catch(() => setAuthenticated(false));
  }, []);
  useEffect(() => {
    if (!wilayaCode) { setMunicipalities([]); setMunicipalityCode(''); return; }
    let active = true;
    void fetch('/api/municipalities?wilayaCode=' + encodeURIComponent(wilayaCode) + '&locale=fr')
      .then(r => r.json()).then((d: { municipalities?: Municipality[] }) => {
        if (active) { setMunicipalities(d.municipalities || []); setMunicipalityCode(''); setQuote(null); }
      }).catch(() => undefined);
    return () => { active = false; };
  }, [wilayaCode]);
  useEffect(() => {
    if (!municipalityCode) { setQuote(null); return; }
    let active = true;
    void fetch('/api/delivery-rates?municipalityCode=' + encodeURIComponent(municipalityCode))
      .then(async r => r.ok ? await r.json() as Quote : { available: false })
      .then(d => { if (active) setQuote(d); })
      .catch(() => { if (active) setQuote({ available: false }); });
    return () => { active = false; };
  }, [municipalityCode]);

  const cartProducts = useMemo(() => cart.map(line => ({
    line, product: products.find(product => product.id === line.productId),
  })).filter((entry): entry is { line: CartLine; product: Product } => Boolean(entry.product)), [cart, products]);
  const subtotal = cartProducts.reduce((sum, entry) => sum + Number(entry.product.priceDzd) * entry.line.quantity, 0);
  const sellerCount = new Set(cartProducts.map(entry => entry.product.seller.id)).size;
  const delivery = quote?.available && quote.feeDzd ? Number(quote.feeDzd) * sellerCount : 0;
  const total = subtotal + delivery;

  function add(product: Product) {
    setCart(current => {
      const found = current.find(line => line.productId === product.id);
      if (found) return current.map(line => line.productId === product.id ? { ...line, quantity: Math.min(product.stock, line.quantity + 1) } : line);
      return [...current, { productId: product.id, quantity: 1 }];
    });
    setMessage('');
  }
  useEffect(() => {
    if (!cartLoaded || handledProductLink.current || products.length === 0) return;
    const linkedProductId = new URLSearchParams(window.location.search).get('productId');
    if (!linkedProductId) { handledProductLink.current = true; return; }
    const linkedProduct = products.find(product => product.id === linkedProductId);
    if (!linkedProduct) return;
    handledProductLink.current = true;
    add(linkedProduct);
    window.history.replaceState(null, '', '/shop');
  }, [products, cartLoaded]);

  function changeQuantity(product: Product, quantity: number) {
    if (quantity <= 0) setCart(current => current.filter(line => line.productId !== product.id));
    else setCart(current => current.map(line => line.productId === product.id ? { ...line, quantity: Math.min(product.stock, quantity) } : line));
  }

  async function checkout() {
    setMessage('');
    if (!authenticated) { setMessage(t.login); return; }
    if (!cartProducts.length || !quote?.available || !municipalityCode) { setMessage(t.noDelivery); return; }
    setBusy(true);
    try {
      const checkoutFingerprint = JSON.stringify({
        address,
        municipalityCode,
        items: [...cart].sort((a, b) => a.productId.localeCompare(b.productId)),
      });
      const storageKey = 'dzlm_checkout_pending';
      let pending: { fingerprint: string; key: string; addressId?: string } | null = null;
      try {
        const stored = localStorage.getItem(storageKey);
        if (stored) pending = JSON.parse(stored) as { fingerprint: string; key: string; addressId?: string };
      } catch {
        localStorage.removeItem(storageKey);
      }
      if (!pending || pending.fingerprint !== checkoutFingerprint || !pending.key) {
        pending = { fingerprint: checkoutFingerprint, key: globalThis.crypto.randomUUID() };
        localStorage.setItem(storageKey, JSON.stringify(pending));
      }

      if (!pending.addressId) {
        const addressResponse = await fetch('/api/addresses', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...address, municipalityCode }),
        });
        const addressData = await addressResponse.json() as { address?: { id: string }; error?: string };
        if (!addressResponse.ok || !addressData.address) throw new Error(addressData.error || 'ADDRESS');
        pending.addressId = addressData.address.id;
        localStorage.setItem(storageKey, JSON.stringify(pending));
      }

      const orderResponse = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': pending.key },
        body: JSON.stringify({ addressId: pending.addressId, items: cart }),
      });
      const orderData = await orderResponse.json() as { orders?: Array<{ orderNumber?: string }>; error?: string };
      if (!orderResponse.ok) {
        const error = orderData.error || '';
        if (error === 'INSUFFICIENT_STOCK' || error === 'PRODUCT_UNAVAILABLE') throw new Error(t.insufficient);
        if (error === 'DELIVERY_UNAVAILABLE') throw new Error(t.deliveryError);
        if (error === 'IDEMPOTENCY_KEY_REUSED') {
          localStorage.removeItem(storageKey);
          throw new Error(t.failed);
        }
        throw new Error(t.failed);
      }
      localStorage.removeItem(storageKey);
      setCart([]);
      const orderNumbers = (orderData.orders || []).map(order => order.orderNumber).filter((value): value is string => Boolean(value));
      setMessage(t.success + ' ' + orderNumbers.length + (orderNumbers.length ? ' · ' + orderNumbers.join(' · ') : ''));
      await loadProducts();
    } catch (error) { setMessage(error instanceof Error ? error.message : t.failed); }
    finally { setBusy(false); }
  }

  const field: React.CSSProperties = { width: '100%', boxSizing: 'border-box', marginTop: 5, padding: 11, borderRadius: 8, border: '1px solid #394254', background: '#0d1119', color: '#f6f7fb' };
  const button: React.CSSProperties = { border: '1px solid #394254', borderRadius: 8, padding: '10px 13px', background: '#202635', color: '#f6f7fb', cursor: 'pointer', fontWeight: 700 };
  return <main dir={locale === 'ar' ? 'rtl' : 'ltr'} style={{ minHeight: '100vh', background: '#0b0d12', color: '#f6f7fb', padding: '22px 14px 50px', fontFamily: 'Arial,sans-serif' }}>
    <div style={{ maxWidth: 1220, margin: '0 auto' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', borderBottom: '1px solid #293142', paddingBottom: 16 }}>
        <div><div style={{ color: '#e7b64b', fontSize: 12, fontWeight: 800, letterSpacing: 2 }}>DZ LIVE MARKET · ALGÉRIE</div><h1 style={{ margin: '7px 0 3px', fontSize: 28 }}>{t.title}</h1><div style={{ color: '#9299a8', fontSize: 13 }}>{t.subtitle}</div></div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button style={button} onClick={() => setLocale(locale === 'fr' ? 'ar' : 'fr')}>{locale === 'fr' ? 'العربية' : 'Français'}</button><a href="/" style={{ ...button, textDecoration: 'none' }}>{t.back}</a><a href="/my-orders" style={{ ...button, textDecoration: 'none' }}>{t.orders}</a></div>
      </header>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(300px,370px)', gap: 18, marginTop: 20, alignItems: 'start' }}>
        <section>
          <input aria-label={t.search} placeholder={t.search} value={query} onChange={e => setQuery(e.target.value)} style={{ ...field, marginBottom: 14 }} />
          {loading ? <p>{t.loading}</p> : products.length === 0 ? <p style={{ color: '#9299a8' }}>{t.noProducts}</p> :
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,230px),1fr))', gap: 13 }}>
              {products.map(product => <article key={product.id} style={{ background: '#141821', border: '1px solid #293142', borderRadius: 12, overflow: 'hidden' }}>
                {product.images[0] ? <img src={product.images[0].url} alt={locale === 'fr' ? product.nameFr : product.nameAr || product.nameFr} style={{ width: '100%', height: 165, objectFit: 'cover', background: '#090b10' }} /> : <div style={{ height: 165, display: 'grid', placeItems: 'center', color: '#9299a8' }}>DZ LIVE MARKET</div>}
                <div style={{ padding: 13 }}>
                  <small style={{ color: '#9299a8' }}>{locale === 'fr' ? product.category.nameFr : product.category.nameAr} · {locale === 'fr' ? product.seller.shopNameFr : product.seller.shopNameAr || product.seller.shopNameFr}</small>
                  <h3 style={{ fontSize: 16, margin: '7px 0' }}>{locale === 'fr' ? product.nameFr : product.nameAr || product.nameFr}</h3>
                  <strong style={{ color: '#e7b64b' }}>{Number(product.priceDzd).toLocaleString(locale === 'fr' ? 'fr-DZ' : 'ar-DZ')} {locale === 'fr' ? 'DA' : 'دج'}</strong>
                  <div style={{ color: '#9299a8', fontSize: 12, margin: '5px 0 10px' }}>{product.stock} · {t.qty}</div>
                  <button onClick={() => add(product)} style={{ ...button, width: '100%', background: '#e7b64b', color: '#171717', borderColor: '#e7b64b' }}>{t.add}</button>
                </div>
              </article>)}
            </div>}
        </section>
        <aside style={{ background: '#141821', border: '1px solid #293142', borderRadius: 12, padding: 15 }}>
          <h2 style={{ margin: '0 0 12px', fontSize: 20 }}>{t.cart}</h2>
          {cartProducts.length === 0 ? <p style={{ color: '#9299a8' }}>{t.empty}</p> : cartProducts.map(({ line, product }) => <div key={product.id} style={{ padding: '10px 0', borderBottom: '1px solid #293142' }}>
            <strong>{locale === 'fr' ? product.nameFr : product.nameAr || product.nameFr}</strong>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 7 }}>
              <span style={{ color: '#e7b64b', fontSize: 13 }}>{(Number(product.priceDzd) * line.quantity).toLocaleString('fr-DZ')} DA</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><button style={button} onClick={() => changeQuantity(product, line.quantity - 1)}>−</button><span>{line.quantity}</span><button style={button} onClick={() => changeQuantity(product, line.quantity + 1)}>+</button></div>
            </div>
          </div>)}
          <div style={{ display: 'grid', gap: 9, marginTop: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{t.subtotal}</span><strong>{subtotal.toLocaleString('fr-DZ')} DA</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{t.delivery}</span><strong>{quote?.available ? (delivery.toLocaleString('fr-DZ') + ' DA') : '—'}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #394254', paddingTop: 10 }}><strong>{t.total}</strong><strong style={{ color: '#e7b64b' }}>{total.toLocaleString('fr-DZ')} DA</strong></div>
          </div>
          <h3 style={{ fontSize: 16, margin: '20px 0 10px' }}>{locale === 'fr' ? 'Adresse de livraison' : 'عنوان التوصيل'}</h3>
          <div style={{ display: 'grid', gap: 9 }}>
            <label>{t.name}<input style={field} value={address.fullName} onChange={e => setAddress(v => ({ ...v, fullName: e.target.value }))} /></label>
            <label>{t.phone}<input type="tel" placeholder="05 / 06 / 07 أو +213" style={field} value={address.phone} onChange={e => setAddress(v => ({ ...v, phone: e.target.value }))} /></label>
            <label>{t.street}<input style={field} value={address.street} onChange={e => setAddress(v => ({ ...v, street: e.target.value }))} /></label>
            <label>{t.wilaya}<select style={field} value={wilayaCode} onChange={e => setWilayaCode(e.target.value)}><option value="">—</option>{wilayas.map(w => <option key={w.code} value={w.code}>{w.code} · {locale === 'fr' ? w.nameFr : w.nameAr}</option>)}</select></label>
            <label>{t.municipality}<select style={field} value={municipalityCode} disabled={!wilayaCode} onChange={e => setMunicipalityCode(e.target.value)}><option value="">—</option>{municipalities.map(m => <option key={m.code} value={m.code}>{locale === 'fr' ? m.nameFr : m.nameAr}</option>)}</select></label>
            <label>{t.postal}<input style={field} value={address.postalCode} onChange={e => setAddress(v => ({ ...v, postalCode: e.target.value }))} /></label>
            {quote?.available && <small style={{ color: '#8fd8b2' }}>{t.deliveryDays}: {quote.minDays}–{quote.maxDays} {locale === 'fr' ? 'jours' : 'أيام'}</small>}
            {municipalityCode && quote && !quote.available && <small style={{ color: '#e7b64b' }}>{t.noDelivery}</small>}
            {!authenticated && <div style={{ color: '#e7b64b', fontSize: 13 }}>{t.login} · <a href="/login" style={{ textDecoration: 'underline' }}>{t.loginLink}</a></div>}
            {message && <p role="status" style={{ background: '#202635', padding: 10, borderRadius: 8, fontSize: 13 }}>{message}</p>}
            <button disabled={busy || !cartProducts.length || !authenticated || !quote?.available} onClick={() => void checkout()} style={{ ...button, background: '#e7b64b', color: '#171717', borderColor: '#e7b64b', opacity: busy || !cartProducts.length || !authenticated || !quote?.available ? .5 : 1 }}>{busy ? t.working : t.checkout}</button>
          </div>
        </aside>
      </div>
    </div>
  </main>;
}
