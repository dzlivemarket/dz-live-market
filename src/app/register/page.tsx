'use client';

import { FormEvent, useState } from 'react';

export default function RegisterPage() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, email, password, preferredLocale: 'fr' }),
      });
      const data = await response.json() as { error?: string; verificationRequired?: boolean };
      if (!response.ok) {
        if (data.error === 'ACCOUNT_ALREADY_EXISTS') throw new Error('هذا البريد الإلكتروني مسجل من قبل.');
        if (data.error === 'EMAIL_DELIVERY_UNAVAILABLE') throw new Error('تم إنشاء الحساب، لكن تعذر إرسال رسالة التأكيد حالياً. استخدم إعادة إرسال رسالة التأكيد بعد تفعيل خدمة البريد.');
        throw new Error('تعذر إنشاء الحساب. تأكد من البيانات وحاول مجدداً.');
      }
      setSuccess(data.verificationRequired === true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر إنشاء الحساب.'); }
    finally { setBusy(false); }
  }

  const field: React.CSSProperties = { width: '100%', padding: 12, marginTop: 6, boxSizing: 'border-box', border: '1px solid #394254', borderRadius: 8, background: '#0d1119', color: '#fff' };
  return <main dir="rtl" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 18, background: '#0b0d12', color: '#f6f7fb', fontFamily: 'Arial,sans-serif' }}>
    <section style={{ width: '100%', maxWidth: 430, padding: 24, background: '#141821', border: '1px solid #293142', borderRadius: 14 }}>
      <div style={{ color: '#e7b64b', fontSize: 12, fontWeight: 800 }}>DZ LIVE MARKET</div>
      {success ? <>
        <h1>تحقق من بريدك الإلكتروني</h1>
        <p role="status" style={{ lineHeight: 1.9, color: '#c7cfdd' }}>تم إنشاء حسابك. أرسلنا رابط تأكيد إلى <strong>{email}</strong>. افتح الرسالة واضغط على رابط التأكيد قبل تسجيل الدخول.</p>
        <p style={{ color: '#aeb5c3', fontSize: 13 }}>إذا لم تصلك الرسالة، تحقق من مجلد البريد غير المرغوب فيه أو اطلب إعادة الإرسال من صفحة تسجيل الدخول.</p>
        <a href="/login" style={{ display: 'block', marginTop: 18, color: '#e7b64b' }}>الانتقال إلى تسجيل الدخول</a>
      </> : <form onSubmit={submit}>
        <h1>إنشاء حساب زبون</h1>
        <label>الاسم الكامل<input required minLength={2} maxLength={120} autoComplete="name" value={fullName} onChange={e => setFullName(e.target.value)} style={field} /></label>
        <label style={{ display: 'block', marginTop: 14 }}>البريد الإلكتروني<input required type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} style={field} /></label>
        <label style={{ display: 'block', marginTop: 14 }}>كلمة المرور (10 أحرف على الأقل)<input required minLength={10} maxLength={128} type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} style={field} /></label>
        {error && <p role="alert" style={{ color: '#ffb8bf' }}>{error}</p>}
        <button disabled={busy} style={{ width: '100%', padding: 12, marginTop: 18, border: 0, borderRadius: 8, background: '#e7b64b', fontWeight: 800 }}>{busy ? 'جارٍ إنشاء الحساب…' : 'إنشاء الحساب'}</button>
        <p style={{ color: '#aeb5c3', fontSize: 13 }}>لديك حساب؟ <a href="/login" style={{ color: '#e7b64b' }}>تسجيل الدخول</a></p>
      </form>}
      <a href="/shop" style={{ color: '#aeb5c3', fontSize: 13 }}>العودة إلى السوق</a>
    </section>
  </main>;
}
