'use client';

import { useCallback, useEffect, useState } from 'react';

type Rate = { id: string; feeDzd: string; minDays: number; maxDays: number; isActive: boolean; updatedAt: string };
type Item = {
  code: string; nameFr: string; nameAr: string; wilayaCode: string;
  wilayaNameFr: string; wilayaNameAr: string; rate: Rate | null;
};
type Wilaya = { code: string; nameFr: string; nameAr: string };
const words = {
  fr: {
    title: 'Livraison et tarifs', subtitle: 'Définissez les frais et délais par commune en DZD.',
    search: 'Rechercher une commune ou wilaya', all: 'Toutes les wilayas', fee: 'Frais (DZD)',
    min: 'Délai min. (jours)', max: 'Délai max. (jours)', active: 'Livraison disponible',
    inactive: 'Désactivée', save: 'Enregistrer', loading: 'Chargement…', empty: 'Aucune commune trouvée.',
    unconfigured: 'Non configuré', configured: 'Configuré', previous: 'Précédent', next: 'Suivant',
    back: 'Administration', saved: 'Tarif enregistré.', error: 'Impossible d’enregistrer ce tarif.',
    info: 'Une commune sans tarif configuré ne doit pas être considérée comme livrable.',
  },
  ar: {
    title: 'التوصيل ورسومه', subtitle: 'حدد رسوم ومدة التوصيل لكل بلدية بالدينار الجزائري.',
    search: 'ابحث عن بلدية أو ولاية', all: 'كل الولايات', fee: 'رسوم التوصيل (دج)',
    min: 'أقل مدة (أيام)', max: 'أقصى مدة (أيام)', active: 'التوصيل متاح',
    inactive: 'معطّل', save: 'حفظ', loading: 'جارٍ التحميل…', empty: 'لم يتم العثور على بلديات.',
    unconfigured: 'غير محدد', configured: 'محدد', previous: 'السابق', next: 'التالي',
    back: 'الإدارة', saved: 'تم حفظ التعريفة.', error: 'تعذر حفظ التعريفة.',
    info: 'البلدية التي لم تُحدد لها تعريفة لا تعتبر قابلة للتوصيل.',
  },
};

export default function AdminDeliveryPage() {
  const [locale, setLocale] = useState<'fr' | 'ar'>('fr');
  const [items, setItems] = useState<Item[]>([]);
  const [wilayas, setWilayas] = useState<Wilaya[]>([]);
  const [query, setQuery] = useState('');
  const [wilayaCode, setWilayaCode] = useState('');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [drafts, setDrafts] = useState<Record<string, { feeDzd: string; minDays: string; maxDays: string; isActive: boolean }>>({});
  const t = words[locale];

  const loadWilayas = useCallback(async () => {
    const response = await fetch('/api/wilayas?locale=fr', { cache: 'no-store' });
    if (!response.ok) throw new Error('WILAYAS');
    const data = await response.json() as { wilayas: Wilaya[] };
    setWilayas(data.wilayas);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page) });
      if (query.trim()) params.set('q', query.trim());
      if (wilayaCode) params.set('wilayaCode', wilayaCode);
      const response = await fetch('/api/admin/delivery-rates?' + params.toString(), { cache: 'no-store' });
      if (!response.ok) throw new Error('LOAD');
      const data = await response.json() as { municipalities: Item[]; pagination: { pages: number; total: number } };
      setItems(data.municipalities);
      setPages(data.pagination.pages);
      setTotal(data.pagination.total);
      setDrafts(current => {
        const next = { ...current };
        for (const item of data.municipalities) {
          if (!next[item.code]) next[item.code] = {
            feeDzd: item.rate?.feeDzd ?? '',
            minDays: String(item.rate?.minDays ?? 1),
            maxDays: String(item.rate?.maxDays ?? 5),
            isActive: item.rate?.isActive ?? false,
          };
        }
        return next;
      });
    } catch { setMessage(t.error); }
    finally { setLoading(false); }
  }, [page, query, wilayaCode, t.error]);

  useEffect(() => { void loadWilayas().catch(() => setMessage(t.error)); }, [loadWilayas, t.error]);
  useEffect(() => { void load(); }, [load]);

  function updateDraft(code: string, patch: Partial<{ feeDzd: string; minDays: string; maxDays: string; isActive: boolean }>) {
    setDrafts(current => ({ ...current, [code]: { ...current[code], ...patch } }));
  }

  async function save(item: Item) {
    const draft = drafts[item.code];
    if (!draft || draft.feeDzd.trim() === '') { setMessage(t.error); return; }
    setBusy(item.code); setMessage('');
    try {
      const response = await fetch('/api/admin/delivery-rates', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          municipalityCode: item.code,
          feeDzd: Number(draft.feeDzd),
          minDays: Number(draft.minDays),
          maxDays: Number(draft.maxDays),
          isActive: draft.isActive,
        }),
      });
      if (!response.ok) throw new Error('SAVE');
      setMessage(t.saved);
      await load();
    } catch { setMessage(t.error); }
    finally { setBusy(null); }
  }

  const input: React.CSSProperties = { width: '100%', minWidth: 0, boxSizing: 'border-box', background: '#0d1119', color: '#f6f7fb', border: '1px solid #394254', borderRadius: 7, padding: '9px 8px', marginTop: 5 };
  const button: React.CSSProperties = { border: '1px solid #394254', borderRadius: 8, padding: '9px 12px', background: '#202635', color: '#f6f7fb', cursor: 'pointer', fontWeight: 700 };
  return (
    <main dir={locale === 'ar' ? 'rtl' : 'ltr'} style={{ minHeight: '100vh', background: '#0b0d12', color: '#f6f7fb', padding: '22px 14px 48px', fontFamily: 'Arial,sans-serif' }}>
      <div style={{ maxWidth: 1180, margin: '0 auto' }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', borderBottom: '1px solid #293142', paddingBottom: 18 }}>
          <div><div style={{ color: '#e7b64b', fontSize: 12, fontWeight: 800 }}>DZ LIVE MARKET · ADMIN</div><h1 style={{ fontSize: 27, margin: '8px 0 4px' }}>{t.title}</h1><p style={{ color: '#9299a8', margin: 0 }}>{t.subtitle}</p></div>
          <div style={{ display: 'flex', gap: 8 }}><button style={button} onClick={() => setLocale(locale === 'fr' ? 'ar' : 'fr')}>{locale === 'fr' ? 'العربية' : 'Français'}</button><a href="/admin" style={{ ...button, textDecoration: 'none' }}>{t.back}</a></div>
        </header>
        <p style={{ background: '#282318', color: '#e7c879', padding: 12, borderRadius: 8, marginTop: 16 }}>{t.info}</p>
        {message && <div role="status" style={{ background: '#202635', border: '1px solid #394254', borderRadius: 8, padding: 11, marginTop: 12 }}>{message}</div>}
        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,240px),1fr))', gap: 10, margin: '18px 0' }}>
          <input aria-label={t.search} placeholder={t.search} value={query} onChange={e => { setQuery(e.target.value); setPage(1); }} style={input} />
          <select aria-label={t.all} value={wilayaCode} onChange={e => { setWilayaCode(e.target.value); setPage(1); }} style={input}>
            <option value="">{t.all}</option>{wilayas.map(w => <option key={w.code} value={w.code}>{w.code} — {locale === 'fr' ? w.nameFr : w.nameAr}</option>)}
          </select>
        </section>
        <div style={{ color: '#9299a8', fontSize: 13, marginBottom: 10 }}>{total} · {page}/{pages}</div>
        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,330px),1fr))', gap: 12 }}>
          {loading ? <p>{t.loading}</p> : items.length === 0 ? <p>{t.empty}</p> : items.map(item => {
            const draft = drafts[item.code] || { feeDzd: '', minDays: '1', maxDays: '5', isActive: false };
            return <article key={item.code} style={{ background: '#141821', border: '1px solid #293142', borderRadius: 11, padding: 14, minWidth: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'start' }}>
                <div><strong>{locale === 'fr' ? item.nameFr : item.nameAr}</strong><div style={{ color: '#9299a8', fontSize: 12, marginTop: 4 }}>{item.wilayaCode} · {locale === 'fr' ? item.wilayaNameFr : item.wilayaNameAr} · {item.code}</div></div>
                <span style={{ color: item.rate ? '#79d6a7' : '#e7b64b', fontSize: 11 }}>{item.rate ? t.configured : t.unconfigured}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginTop: 13 }}>
                <label style={{ fontSize: 12, color: '#aeb5c3' }}>{t.fee}<input type="number" min="0" max="100000000" step="0.01" value={draft.feeDzd} onChange={e => updateDraft(item.code, { feeDzd: e.target.value })} style={input} /></label>
                <label style={{ fontSize: 12, color: '#aeb5c3' }}>{t.min}<input type="number" min="0" max="90" step="1" value={draft.minDays} onChange={e => updateDraft(item.code, { minDays: e.target.value })} style={input} /></label>
                <label style={{ fontSize: 12, color: '#aeb5c3' }}>{t.max}<input type="number" min="0" max="90" step="1" value={draft.maxDays} onChange={e => updateDraft(item.code, { maxDays: e.target.value })} style={input} /></label>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 12 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13 }}><input type="checkbox" checked={draft.isActive} onChange={e => updateDraft(item.code, { isActive: e.target.checked })} />{draft.isActive ? t.active : t.inactive}</label>
                <button disabled={busy === item.code} onClick={() => void save(item)} style={{ ...button, background: '#e7b64b', color: '#171717', borderColor: '#e7b64b' }}>{busy === item.code ? '…' : t.save}</button>
              </div>
            </article>;
          })}
        </section>
        <nav style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, marginTop: 22 }}>
          <button disabled={page <= 1 || loading} style={button} onClick={() => setPage(p => Math.max(1, p - 1))}>{t.previous}</button>
          <span>{page} / {pages}</span>
          <button disabled={page >= pages || loading} style={button} onClick={() => setPage(p => Math.min(pages, p + 1))}>{t.next}</button>
        </nav>
      </div>
    </main>
  );
}
