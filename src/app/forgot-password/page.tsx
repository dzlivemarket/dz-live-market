'use client';

import { FormEvent, useState } from 'react';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch('/api/auth/password/forgot', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }),
      });
      if (!response.ok) throw new Error('تعذر إرسال طلب الاستعادة حالياً. حاول لاحقاً.');
      setMessage('إذا كان البريد مرتبطاً بحساب، فستصلك رسالة تحتوي على رابط استعادة صالح لمدة ساعة.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'حدث خطأ.'); }
    finally { setBusy(false); }
  }

  return <main dir="rtl" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20, background: '#0b0d12', color: '#f6f7fb', fontFamily: 'Arial,sans-serif' }}>
    <form onSubmit={submit} style={{ maxWidth: 430, width: '100%', padding: 26, background: '#141821', border: '1px solid #293142', borderRadius: 14 }}>
      <strong style={{ color: '#e7b64b' }}>DZ LIVE MARKET</strong><h1>استعادة كلمة المرور</h1>
      <p style={{ color: '#aeb5c3', lineHeight: 1.8 }}>أدخل بريدك الإلكتروني وسنرسل رابطاً آمناً إذا كان مرتبطاً بحساب.</p>
      <input required type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="البريد الإلكتروني" style={{ width: '100%', padding: 12, border: '1px solid #394254', borderRadius: 8, background: '#0d1119', color: '#fff' }} />
      {error && <p role="alert" style={{ color: '#ffb8bf' }}>{error}</p>}
      {message && <p role="status" style={{ color: '#c7cfdd', lineHeight: 1.8 }}>{message}</p>}
      <button disabled={busy} style={{ width: '100%', padding: 12, marginTop: 16, border: 0, borderRadius: 8, background: '#e7b64b', fontWeight: 800 }}>{busy ? 'جارٍ الإرسال…' : 'إرسال رابط الاستعادة'}</button>
      <p><a href="/login" style={{ color: '#e7b64b' }}>العودة إلى تسجيل الدخول</a></p>
    </form>
  </main>;
}
