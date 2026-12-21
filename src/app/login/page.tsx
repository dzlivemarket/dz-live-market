'use client';

import { FormEvent, useState } from 'react';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json() as { error?: string };
      if (data.error === 'EMAIL_NOT_VERIFIED') {
        setNotice('يجب تأكيد بريدك الإلكتروني أولاً. يمكنك طلب إرسال رابط جديد.');
        return;
      }
      if (!response.ok) throw new Error(data.error === 'INVALID_CREDENTIALS' ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' : 'تعذر تسجيل الدخول.');
      window.location.href = '/shop';
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر تسجيل الدخول.'); }
    finally { setBusy(false); }
  }

  async function resendVerification() {
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/auth/resend-verification', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }),
      });
      if (!response.ok) throw new Error('تعذر إرسال الرسالة حالياً. حاول لاحقاً.');
      setNotice('إذا كان الحساب يحتاج إلى تأكيد، فستصلك رسالة جديدة.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر إرسال الرسالة.'); }
    finally { setBusy(false); }
  }

  const field: React.CSSProperties = { width: '100%', padding: 12, marginTop: 6, boxSizing: 'border-box', border: '1px solid #394254', borderRadius: 8, background: '#0d1119', color: '#fff' };
  return <main dir="rtl" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 18, background: '#0b0d12', color: '#f6f7fb', fontFamily: 'Arial,sans-serif' }}>
    <form onSubmit={submit} style={{ width: '100%', maxWidth: 430, padding: 24, background: '#141821', border: '1px solid #293142', borderRadius: 14 }}>
      <div style={{ color: '#e7b64b', fontSize: 12, fontWeight: 800 }}>DZ LIVE MARKET</div><h1>تسجيل الدخول</h1>
      <label>البريد الإلكتروني<input required type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} style={field} /></label>
      <label style={{ display: 'block', marginTop: 14 }}>كلمة المرور<input required type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} style={field} /></label>
      <p style={{ textAlign: 'left', marginTop: 8 }}><a href="/forgot-password" style={{ color: '#e7b64b', fontSize: 13 }}>نسيت كلمة المرور؟</a></p>
      {error && <p role="alert" style={{ color: '#ffb8bf' }}>{error}</p>}
      {notice && <div role="status" style={{ color: '#c7cfdd', lineHeight: 1.8 }}><p>{notice}</p><button type="button" disabled={busy || !email} onClick={resendVerification} style={{ border: '1px solid #e7b64b', borderRadius: 8, padding: 9, background: 'transparent', color: '#e7b64b' }}>إعادة إرسال رسالة التأكيد</button></div>}
      <button disabled={busy} style={{ width: '100%', padding: 12, marginTop: 18, border: 0, borderRadius: 8, background: '#e7b64b', fontWeight: 800 }}>{busy ? 'جارٍ الدخول…' : 'دخول'}</button>
      <p style={{ color: '#aeb5c3', fontSize: 13 }}>ليس لديك حساب؟ <a href="/register" style={{ color: '#e7b64b' }}>إنشاء حساب جديد</a></p>
      <a href="/shop" style={{ color: '#aeb5c3', fontSize: 13 }}>العودة إلى السوق</a>
    </form>
  </main>;
}
