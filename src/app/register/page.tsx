'use client';

import { FormEvent, useState } from 'react';

export default function RegisterPage() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, email, password, preferredLocale: 'fr' }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error === 'ACCOUNT_ALREADY_EXISTS' ? 'هذا البريد الإلكتروني مسجل من قبل.' : 'تعذر إنشاء الحساب. تأكد من البيانات.');
      window.location.href = '/shop';
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر إنشاء الحساب.'); }
    finally { setBusy(false); }
  }
  const field: React.CSSProperties = { width: '100%', padding: 12, marginTop: 6, boxSizing: 'border-box', border: '1px solid #394254', borderRadius: 8, background: '#0d1119', color: '#fff' };
  return <main dir="rtl" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 18, background: '#0b0d12', color: '#f6f7fb', fontFamily: 'Arial,sans-serif' }}>
    <form onSubmit={submit} style={{ width: '100%', maxWidth: 430, padding: 24, background: '#141821', border: '1px solid #293142', borderRadius: 14 }}>
      <div style={{ color: '#e7b64b', fontSize: 12, fontWeight: 800 }}>DZ LIVE MARKET</div><h1>إنشاء حساب زبون</h1>
      <label>الاسم الكامل<input required minLength={2} maxLength={120} autoComplete="name" value={fullName} onChange={e => setFullName(e.target.value)} style={field} /></label>
      <label style={{ display: 'block', marginTop: 14 }}>البريد الإلكتروني<input required type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} style={field} /></label>
      <label style={{ display: 'block', marginTop: 14 }}>كلمة المرور (10 أحرف على الأقل)<input required minLength={10} maxLength={128} type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} style={field} /></label>
      {error && <p role="alert" style={{ color: '#ffb8bf' }}>{error}</p>}
      <button disabled={busy} style={{ width: '100%', padding: 12, marginTop: 18, border: 0, borderRadius: 8, background: '#e7b64b', fontWeight: 800 }}>{busy ? 'جارٍ إنشاء الحساب…' : 'إنشاء الحساب'}</button>
      <p style={{ color: '#aeb5c3', fontSize: 13 }}>لديك حساب؟ <a href="/login" style={{ color: '#e7b64b' }}>تسجيل الدخول</a></p>
      <a href="/shop" style={{ color: '#aeb5c3', fontSize: 13 }}>العودة إلى السوق</a>
    </form>
  </main>;
}
