'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';

type Image = { id: string; url: string; altFr?: string | null };
type Product = {
  id: string; nameFr: string; nameAr?: string | null; descriptionFr?: string | null;
  priceDzd: string | number; stock: number; status: 'DRAFT' | 'ACTIVE' | 'HIDDEN' | 'ARCHIVED';
  images: Image[];
};
type Category = { id: string; nameFr: string; nameAr: string; children: Category[] };
type ApiError = { error?: string; message?: string };

const panel: React.CSSProperties = { background: '#141821', border: '1px solid #293142', borderRadius: 16, padding: 20 };
const field: React.CSSProperties = { width: '100%', background: '#0b0f17', border: '1px solid #343d50', color: '#f7f8fb', borderRadius: 9, padding: '11px 12px', marginTop: 6 };
const button: React.CSSProperties = { border: 0, borderRadius: 9, padding: '10px 14px', fontWeight: 700, cursor: 'pointer' };

export default function SellerDashboardPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [imageFiles, setImageFiles] = useState<Record<string, File | null>>({});
  const [form, setForm] = useState({ categoryId: '', nameFr: '', nameAr: '', descriptionFr: '', priceDzd: '', stock: '1' });

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [p, c] = await Promise.all([
        fetch('/api/seller/products', { cache: 'no-store' }),
        fetch('/api/categories', { cache: 'no-store' }),
      ]);
      const pd = await p.json() as { products?: Product[]; error?: string };
      const cd = await c.json() as { categories?: Category[] };
      if (!p.ok) throw new Error(pd.error || 'Impossible de charger les produits.');
      setProducts(pd.products || []);
      setCategories(cd.categories || []);
      if (!form.categoryId && cd.categories?.length) setForm(v => ({ ...v, categoryId: cd.categories![0].id }));
    } catch (e) { setError(e instanceof Error ? e.message : 'Erreur de chargement.'); }
    finally { setLoading(false); }
  }, [form.categoryId]);

  useEffect(() => { void load(); }, [load]);

  async function submitProduct(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const res = await fetch('/api/seller/products', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, priceDzd: Number(form.priceDzd), stock: Number(form.stock) }),
      });
      const data = await res.json() as { product?: Product } & ApiError;
      if (!res.ok) throw new Error(data.error || 'Création impossible.');
      setForm(v => ({ ...v, nameFr: '', nameAr: '', descriptionFr: '', priceDzd: '', stock: '1' }));
      setNotice('Produit créé comme brouillon. Ajoutez une image avant de le publier.');
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Erreur.'); }
    finally { setBusy(false); }
  }

  async function productAction(url: string, method: string, body?: unknown) {
    setBusy(true); setError(''); setNotice('');
    try {
      const res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
      const data = await res.json().catch(() => ({})) as ApiError;
      if (!res.ok) throw new Error(data.error || 'Action impossible.');
      setNotice('Modification enregistrée.'); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Erreur.'); }
    finally { setBusy(false); }
  }

  async function removeImage(productId: string, imageId: string) {
    if (!confirm('Supprimer cette image ?')) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch(`/api/seller/products/${productId}/images/${imageId}`, { method: 'DELETE' });
      const result = await response.json() as ApiError & { storageDeleted?: boolean };
      if (!response.ok) throw new Error(result.error || 'Échec de la suppression.');
      setNotice(result.storageDeleted
        ? 'Image supprimée.'
        : 'Image retirée du produit ; le nettoyage du stockage distant reste à effectuer.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur de suppression.');
    } finally {
      setBusy(false);
    }
  }

  async function addImage(productId: string) {
    const file = imageFiles[productId];
    if (!file) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const data = new FormData();
      data.set('file', file);
      const response = await fetch(`/api/seller/products/${productId}/images`, {
        method: 'POST',
        body: data,
      });
      const result = await response.json() as ApiError;
      if (!response.ok) throw new Error(result.error || 'Échec du téléversement.');
      setImageFiles(v => ({ ...v, [productId]: null }));
      setNotice('Image téléversée avec succès.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur de téléversement.');
    } finally {
      setBusy(false);
    }
  }

  const allCategories = categories.flatMap(c => [c, ...c.children]);
  const activeCount = products.filter(p => p.status === 'ACTIVE').length;

  return <main style={{ minHeight: '100vh', background: '#0b0d12', color: '#f6f7fb', padding: '28px 16px', fontFamily: 'Arial,sans-serif' }}>
    <div style={{ maxWidth: 1180, margin: '0 auto' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap', marginBottom: 24 }}>
        <div><div style={{ color: '#e7b64b', fontWeight: 800, letterSpacing: 2, fontSize: 12 }}>DZ LIVE MARKET</div><h1 style={{ margin: '8px 0 4px', fontSize: 30 }}>Espace vendeur</h1><div style={{ color: '#9299a8' }}>Gérez vos produits et leur disponibilité.</div></div>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}><a href="/seller/orders" style={{ color: '#e7b64b' }}>Commandes</a><a href="/seller/live" style={{ color: '#e7b64b' }}>Direct</a><a href="/" style={{ color: '#e7b64b' }}>← Retour au marché</a></div>
      </header>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12, marginBottom: 20 }}>
        {[['Produits', products.length], ['En ligne', activeCount], ['Brouillons', products.filter(p => p.status === 'DRAFT').length]].map(([label, value]) => <div key={String(label)} style={panel}><div style={{ color: '#9299a8', fontSize: 13 }}>{label}</div><strong style={{ display: 'block', fontSize: 28, marginTop: 7 }}>{value}</strong></div>)}
      </div>
      {error && <p role="alert" style={{ background: '#482329', color: '#ffdce0', padding: 12, borderRadius: 9 }}>{error}</p>}
      {notice && <p role="status" style={{ background: '#203b31', color: '#d2f7e5', padding: 12, borderRadius: 9 }}>{notice}</p>}
      <section style={{ ...panel, marginBottom: 20 }}>
        <h2 style={{ marginTop: 0 }}>Ajouter un produit</h2>
        <form onSubmit={submitProduct} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 14 }}>
          <label>Nom du produit (français)<input required minLength={2} maxLength={160} style={field} value={form.nameFr} onChange={e => setForm(v => ({ ...v, nameFr: e.target.value }))} /></label>
          <label>Nom du produit (العربية)<input maxLength={160} style={field} value={form.nameAr} onChange={e => setForm(v => ({ ...v, nameAr: e.target.value }))} /></label>
          <label>Catégorie<select required style={field} value={form.categoryId} onChange={e => setForm(v => ({ ...v, categoryId: e.target.value }))}><option value="">Choisir</option>{allCategories.map(c => <option key={c.id} value={c.id}>{c.nameFr}</option>)}</select></label>
          <label>Prix (DZD)<input required type="number" min="1" step="0.01" style={field} value={form.priceDzd} onChange={e => setForm(v => ({ ...v, priceDzd: e.target.value }))} /></label>
          <label>Stock<input required type="number" min="0" step="1" style={field} value={form.stock} onChange={e => setForm(v => ({ ...v, stock: e.target.value }))} /></label>
          <label style={{ gridColumn: '1/-1' }}>Description<input maxLength={5000} style={field} value={form.descriptionFr} onChange={e => setForm(v => ({ ...v, descriptionFr: e.target.value }))} /></label>
          <div style={{ gridColumn: '1/-1' }}><button disabled={busy || !form.categoryId} style={{ ...button, background: '#e7b64b', color: '#151515' }}>{busy ? 'Enregistrement…' : 'Créer le brouillon'}</button></div>
        </form>
      </section>
      <section>
        <h2>Mes produits</h2>
        {loading ? <p style={{ color: '#9299a8' }}>Chargement…</p> : products.length === 0 ? <div style={panel}>Aucun produit pour le moment. Créez votre premier produit ci-dessus.</div> :
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(270px,1fr))', gap: 14 }}>
            {products.map(p => <article key={p.id} style={{ ...panel, padding: 0, overflow: 'hidden' }}>
              {p.images[0] ? <img src={p.images[0].url} alt={p.nameFr} style={{ width: '100%', height: 170, objectFit: 'cover', background: '#080a0e' }} /> : <div style={{ height: 110, display: 'grid', placeItems: 'center', color: '#9299a8', background: '#10141d' }}>Aucune image</div>}
              <div style={{ padding: 12, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {p.images.map(image => <div key={image.id} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#0b0f17', border: '1px solid #343d50', borderRadius: 8, padding: 5 }}>
                  <img src={image.url} alt={image.altFr || p.nameFr} style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 5 }} />
                  <button type="button" disabled={busy} aria-label="Supprimer cette image" onClick={() => void removeImage(p.id, image.id)} style={{ ...button, padding: '6px 8px', background: '#482329', color: '#ffdce0' }}>×</button>
                </div>)}
              </div>
              <div style={{ padding: 16, paddingTop: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><strong>{p.nameFr}</strong><small style={{ color: p.status === 'ACTIVE' ? '#6ee7ad' : '#e7b64b' }}>{p.status}</small></div>
                <p style={{ color: '#e7b64b', margin: '8px 0' }}>{Number(p.priceDzd).toLocaleString('fr-DZ')} DA · Stock : {p.stock}</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
                  <input
                    aria-label="Choisir une image du produit"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    style={{ ...field, marginTop: 0, minWidth: 0 }}
                    onChange={e => setImageFiles(v => ({ ...v, [p.id]: e.target.files?.[0] || null }))}
                  />
                  <button disabled={busy || !imageFiles[p.id] || p.images.length >= 8} onClick={() => void addImage(p.id)} style={{ ...button, background: '#30394b', color: 'white' }}>
                    {busy ? 'Téléversement…' : 'Téléverser l’image'}
                  </button>
                  <small style={{ color: '#9299a8' }}>JPEG, PNG, WebP ou GIF · 5 Mo maximum · 8 images par produit</small>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                  {p.status !== 'ACTIVE' ? <button disabled={busy} onClick={() => void productAction(`/api/seller/products/${p.id}/status`, 'PATCH', { status: 'ACTIVE' })} style={{ ...button, background: '#e7b64b', color: '#171717' }}>Publier</button> : <button disabled={busy} onClick={() => void productAction(`/api/seller/products/${p.id}/status`, 'PATCH', { status: 'HIDDEN' })} style={{ ...button, background: '#30394b', color: 'white' }}>Masquer</button>}
                  {p.status === 'DRAFT' && <button disabled={busy} onClick={() => { if (confirm('Supprimer ce brouillon ?')) void productAction(`/api/seller/products/${p.id}`, 'DELETE'); }} style={{ ...button, background: '#482329', color: '#ffdce0' }}>Supprimer</button>}
                </div>
              </div>
            </article>)}
          </div>}
      </section>
    </div>
  </main>;
}
