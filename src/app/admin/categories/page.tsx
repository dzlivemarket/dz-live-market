'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

type Category = {
  id: string; slug: string; nameFr: string; nameAr: string; parentId: string | null;
  _count: { products: number; children: number };
  parent: { id: string; nameFr: string; nameAr: string } | null;
};

const copy = {
  fr: { title: 'Gestion des catégories', subtitle: 'Organisez les catégories et sous-catégories du marché.', add: 'Ajouter', edit: 'Modifier', save: 'Enregistrer', cancel: 'Annuler', remove: 'Supprimer', slug: 'Slug (ex. electronique)', fr: 'Nom français', ar: 'Nom arabe', parent: 'Catégorie parente', root: 'Catégorie principale', products: 'Produits', children: 'Sous-catégories', actions: 'Actions', loading: 'Chargement…', error: 'Une erreur est survenue.', saved: 'Catégorie enregistrée.', deleted: 'Catégorie supprimée.', used: 'Impossible de supprimer : cette catégorie contient des produits ou des sous-catégories.', slugExists: 'Ce slug existe déjà.', none: 'Aucune catégorie.', confirm: 'Supprimer cette catégorie ?', back: 'Retour administration' },
  ar: { title: 'إدارة التصنيفات', subtitle: 'تنظيم تصنيفات السوق والتصنيفات الفرعية.', add: 'إضافة', edit: 'تعديل', save: 'حفظ', cancel: 'إلغاء', remove: 'حذف', slug: 'الرابط المختصر (مثال electronique)', fr: 'الاسم بالفرنسية', ar: 'الاسم بالعربية', parent: 'التصنيف الرئيسي', root: 'تصنيف رئيسي', products: 'المنتجات', children: 'التصنيفات الفرعية', actions: 'الإجراءات', loading: 'جارٍ التحميل…', error: 'حدث خطأ.', saved: 'تم حفظ التصنيف.', deleted: 'تم حذف التصنيف.', used: 'لا يمكن الحذف: يحتوي التصنيف على منتجات أو تصنيفات فرعية.', slugExists: 'هذا الرابط المختصر مستخدم بالفعل.', none: 'لا توجد تصنيفات.', confirm: 'هل تريد حذف هذا التصنيف؟', back: 'العودة إلى الإدارة' },
};

export default function AdminCategoriesPage() {
  const [locale, setLocale] = useState<'fr' | 'ar'>('fr');
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState({ slug: '', nameFr: '', nameAr: '', parentId: '' });
  const t = copy[locale];

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/admin/categories', { cache: 'no-store' });
      if (!response.ok) throw new Error();
      const data = await response.json() as { categories: Category[] };
      setCategories(data.categories);
    } catch { setMessage(t.error); }
    finally { setLoading(false); }
  }, [t.error]);

  useEffect(() => { void load(); }, [load]);

  const parentOptions = useMemo(() => categories.filter(item => item.id !== editing), [categories, editing]);
  function reset() {
    setEditing(null);
    setForm({ slug: '', nameFr: '', nameAr: '', parentId: '' });
  }
  function beginEdit(item: Category) {
    setEditing(item.id);
    setForm({ slug: item.slug, nameFr: item.nameFr, nameAr: item.nameAr, parentId: item.parentId || '' });
    setMessage('');
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setMessage('');
    try {
      const response = await fetch(editing ? '/api/admin/categories/' + editing : '/api/admin/categories', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, parentId: form.parentId || null }),
      });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) {
        if (data.error === 'SLUG_ALREADY_EXISTS') throw new Error('SLUG');
        throw new Error(data.error || 'ERROR');
      }
      setMessage(t.saved); reset(); await load();
    } catch (error) {
      setMessage(error instanceof Error && error.message === 'SLUG' ? t.slugExists : t.error);
    } finally { setBusy(false); }
  }
  async function remove(id: string) {
    if (!window.confirm(t.confirm)) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/admin/categories/' + id, { method: 'DELETE' });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(data.error || 'ERROR');
      setMessage(t.deleted); if (editing === id) reset(); await load();
    } catch (error) {
      setMessage(error instanceof Error && error.message === 'CATEGORY_IN_USE' ? t.used : t.error);
    } finally { setBusy(false); }
  }

  const inputStyle: React.CSSProperties = { width: '100%', boxSizing: 'border-box', background: '#0d1119', color: '#f6f7fb', border: '1px solid #394254', borderRadius: 8, padding: '11px 12px', marginTop: 6 };
  const button: React.CSSProperties = { border: '1px solid #394254', borderRadius: 8, padding: '9px 12px', background: '#202635', color: '#f6f7fb', cursor: 'pointer', fontWeight: 700 };
  return (
    <main dir={locale === 'ar' ? 'rtl' : 'ltr'} style={{ minHeight: '100vh', background: '#0b0d12', color: '#f6f7fb', padding: '24px 16px 48px', fontFamily: 'Arial,sans-serif' }}>
      <div style={{ maxWidth: 1100, margin: '0 auto' }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, borderBottom: '1px solid #293142', paddingBottom: 18 }}>
          <div><div style={{ color: '#e7b64b', fontSize: 12, fontWeight: 800 }}>DZ LIVE MARKET · ADMIN</div><h1 style={{ fontSize: 28, margin: '8px 0 4px' }}>{t.title}</h1><p style={{ color: '#9299a8', margin: 0 }}>{t.subtitle}</p></div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button style={button} onClick={() => setLocale(locale === 'fr' ? 'ar' : 'fr')}>{locale === 'fr' ? 'العربية' : 'Français'}</button><a href="/admin" style={{ ...button, textDecoration: 'none' }}>{t.back}</a></div>
        </header>
        {message && <div role="status" style={{ background: '#202635', border: '1px solid #394254', borderRadius: 9, padding: 12, marginTop: 16 }}>{message}</div>}
        <section style={{ background: '#141821', border: '1px solid #293142', borderRadius: 12, padding: 18, marginTop: 20 }}>
          <h2 style={{ margin: '0 0 14px', fontSize: 18 }}>{editing ? t.edit : t.add}</h2>
          <form onSubmit={submit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,220px),1fr))', gap: 12 }}>
            <label>{t.slug}<input required minLength={2} maxLength={100} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={form.slug} onChange={e => setForm({ ...form, slug: e.target.value })} style={inputStyle} /></label>
            <label>{t.fr}<input required minLength={2} maxLength={120} value={form.nameFr} onChange={e => setForm({ ...form, nameFr: e.target.value })} style={inputStyle} /></label>
            <label>{t.ar}<input required minLength={2} maxLength={120} value={form.nameAr} onChange={e => setForm({ ...form, nameAr: e.target.value })} style={inputStyle} /></label>
            <label>{t.parent}<select value={form.parentId} onChange={e => setForm({ ...form, parentId: e.target.value })} style={inputStyle}><option value="">{t.root}</option>{parentOptions.map(item => <option key={item.id} value={item.id}>{item.nameFr} — {item.nameAr}</option>)}</select></label>
            <div style={{ display: 'flex', gap: 8, alignItems: 'end' }}><button disabled={busy} type="submit" style={{ ...button, background: '#e7b64b', color: '#171717', borderColor: '#e7b64b' }}>{t.save}</button>{editing && <button type="button" onClick={reset} style={button}>{t.cancel}</button>}</div>
          </form>
        </section>
        <section style={{ marginTop: 20, background: '#141821', border: '1px solid #293142', borderRadius: 12, overflow: 'hidden' }}>
          {loading ? <p style={{ padding: 18, color: '#9299a8' }}>{t.loading}</p> : categories.length === 0 ? <p style={{ padding: 18, color: '#9299a8' }}>{t.none}</p> : categories.map(item => (
            <div key={item.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap', padding: 15, borderBottom: '1px solid #293142' }}>
              <div style={{ minWidth: 180, flex: 1 }}>
                <strong>{item.parent ? '↳ ' : ''}{locale === 'fr' ? item.nameFr : item.nameAr}</strong>
                <div style={{ color: '#9299a8', fontSize: 12, marginTop: 4 }}>{item.slug} · {item.nameFr} / {item.nameAr}{item.parent ? ' · ' + (locale === 'fr' ? item.parent.nameFr : item.parent.nameAr) : ''}</div>
                <small style={{ color: '#9299a8' }}>{t.products}: {item._count.products} · {t.children}: {item._count.children}</small>
              </div>
              <div style={{ display: 'flex', gap: 8 }}><button style={button} onClick={() => beginEdit(item)}>{t.edit}</button><button style={{ ...button, borderColor: '#8d4149', color: '#ffb8bf' }} disabled={busy || item._count.products > 0 || item._count.children > 0} onClick={() => void remove(item.id)}>{t.remove}</button></div>
            </div>
          ))}
        </section>
      </div>
    </main>
  );
}
