'use client';

import { FormEvent, useEffect, useState } from 'react';

export default function ResetPasswordPage() {
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { setToken(new URLSearchParams(window.location.search).get('token') || ''); }, []);

  async function submit(event: FormEvent) {
    event.preventDefault(); setError(''); setMessage('');
    if (password !== confirm) { setError('كلمتا المرور غير متطابقتين.'); return; }
    setBusy(true);
    try {
      const response = await fetch('/api/auth/password/reset', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, password }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error === 'INVALID_OR_EXPIRED_TOKEN' ? 'رابط الاستعادة غير صالح أو انتهت صلاحيته.' : 'تعذر تغيير كلمة المرور.');
      setMessage('تم تغيير كلمة المرور بنجاح. يمكنك الآن تسجيل الدخول.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'حدث خطأ.'); }
    finally { setBusy(false); }
  }

  return <main dir="rtl" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20, background: '#0b0d12', color: '#f6f7fb', fontFamily: 'Arial,sans-serif' }}>
    <form onSubmit={submit} style={{ maxWidth: 430, width: '100%', padding: 26, background: '#141821', border: '1px solid #293142', borderRadius: 14 }}>
      <strong style={{ color: '#e7b64b' }}>DZ LIVE MARKET</strong><h1>اختيار كلمة مرور جديدة</h1>
      {!token && <p role="alert" style={{ color: '#ffb8bf' }}>رابط الاستعادة غير مكتمل.</p>}
      <label>كلمة المرور الجديدة<input required minLength={10} maxLength={128} type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} style={{ display: 'block', width: '100%', padding: 12, marginTop: 6, border: '1px solid #394254', borderRadius: 8, background: '#0d1119', color: '#fff' }} /></label>
      <label style={{ display: 'block', marginTop: 14 }}>تأكيد كلمة المرور<input required minLength={10} maxLength={128} type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} style={{ display: 'block', width: '100%', padding: 12, marginTop: 6, border: '1px solid #394254', borderRadius: 8, background: '#0d1119', color: '#fff' }} /></label>
      {error && <p role="alert" style={{ color: '#ffb8bf' }}>{error}</p>}
      {message && <p role="status" style={{ color: '#c7cfdd' }}>{message}</p>}
      {message ? <a href="/login" style={{ color: '#e7b64b' }}>تسجيل الدخول</a> : <button disabled={busy || !token} style={{ width: '100%', padding: 12, marginTop: 18, border: 0, borderRadius: 8, background: '#e7b64b', fontWeight: 800 }}>{busy ? 'جارٍ الحفظ…' : 'تغيير كلمة المرور'}</button>}
    </form>
  </main>;
}
