'use client';

import { useCallback, useEffect, useState } from 'react';

type Application = {
  id: string; shopNameFr: string; shopNameAr?: string | null; descriptionFr?: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED'; createdAt: string;
  user: { fullName: string; email: string; phone?: string | null };
  wilaya: { nameFr: string; nameAr: string }; municipality: { nameFr: string; nameAr: string };
};

export default function AdminSellersPage() {
  const [items, setItems] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [filter, setFilter] = useState('PENDING');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const res = await fetch('/api/admin/sellers', { cache: 'no-store' });
      const data = await res.json() as { applications?: Application[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Accès refusé ou erreur de chargement.');
      setItems(data.applications || []);
    } catch (e) { setError(e instanceof Error ? e.message : 'Erreur.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function decide(id: string, status: 'APPROVED' | 'REJECTED' | 'SUSPENDED') {
    setBusyId(id); setError('');
    try {
      const res = await fetch(`/api/admin/sellers/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) });
      const data = await res.json() as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Modification impossible.');
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Erreur.'); }
    finally { setBusyId(''); }
  }

  const visible = filter === 'ALL' ? items : items.filter(x => x.status === filter);
  const action: React.CSSProperties = { border: 0, borderRadius: 8, padding: '9px 12px', fontWeight: 700, cursor: 'pointer' };

  return <main style={{ minHeight: '100vh', background: '#0b0d12', color: '#f6f7fb', padding: '28px 16px', fontFamily: 'Arial,sans-serif' }}>
    <div style={{ maxWidth: 1150, margin: '0 auto' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
        <div><div style={{ color: '#e7b64b', fontSize: 12, fontWeight: 800, letterSpacing: 2 }}>DZ LIVE MARKET · ADMIN</div><h1>Demandes des vendeurs</h1></div><a href="/" style={{ color: '#e7b64b' }}>← Marché</a>
      </header>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '18px 0' }}>
        {[['PENDING','En attente'],['APPROVED','Approuvés'],['REJECTED','Refusés'],['SUSPENDED','Suspendus'],['ALL','Tous']].map(([v,l]) => <button key={v} onClick={() => setFilter(v)} style={{ ...action, background: filter === v ? '#e7b64b' : '#202635', color: filter === v ? '#151515' : 'white' }}>{l}</button>)}
      </div>
      {error && <p role="alert" style={{ background: '#482329', padding: 12, borderRadius: 8 }}>{error}</p>}
      {loading ? <p>Chargement…</p> : visible.length === 0 ? <p style={{ background: '#141821', padding: 20, borderRadius: 12 }}>Aucune demande dans cette catégorie.</p> :
        <div style={{ display: 'grid', gap: 12 }}>
          {visible.map(x => <article key={x.id} style={{ background: '#141821', border: '1px solid #293142', borderRadius: 14, padding: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div><h2 style={{ margin: '0 0 5px', fontSize: 20 }}>{x.shopNameFr}</h2><div style={{ color: '#9299a8' }}>{x.shopNameAr || ''}</div></div>
              <strong style={{ color: x.status === 'APPROVED' ? '#6ee7ad' : '#e7b64b' }}>{x.status}</strong>
            </div>
            <p style={{ marginBottom: 6 }}>{x.user.fullName} · {x.user.email} {x.user.phone ? `· ${x.user.phone}` : ''}</p>
            <p style={{ color: '#9299a8', marginTop: 0 }}>{x.wilaya.nameFr} / {x.municipality.nameFr}</p>
            {x.descriptionFr && <p>{x.descriptionFr}</p>}
            <small style={{ color: '#9299a8' }}>Demande du {new Date(x.createdAt).toLocaleDateString('fr-DZ')}</small>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
              {x.status !== 'APPROVED' && <button disabled={busyId === x.id} onClick={() => void decide(x.id, 'APPROVED')} style={{ ...action, background: '#e7b64b', color: '#151515' }}>Approuver</button>}
              {x.status !== 'REJECTED' && <button disabled={busyId === x.id} onClick={() => void decide(x.id, 'REJECTED')} style={{ ...action, background: '#482329', color: '#ffdce0' }}>Refuser</button>}
              {x.status !== 'SUSPENDED' && x.status === 'APPROVED' && <button disabled={busyId === x.id} onClick={() => void decide(x.id, 'SUSPENDED')} style={{ ...action, background: '#30394b', color: 'white' }}>Suspendre</button>}
            </div>
          </article>)}
        </div>}
    </div>
  </main>;
}
