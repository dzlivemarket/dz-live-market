'use client';

import { useEffect, useState } from 'react';

export default function VerifyEmailPage() {
  const [message, setMessage] = useState('جارٍ التحقق من الرابط…');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('token');
    if (!token) { setFailed(true); setMessage('رابط التأكيد غير صالح أو ناقص.'); return; }
    fetch('/api/auth/verify-email', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
    }).then(async response => {
      if (!response.ok) throw new Error('invalid');
      window.location.replace('/shop');
    }).catch(() => { setFailed(true); setMessage('انتهت صلاحية الرابط أو تم استخدامه من قبل. اطلب رسالة تأكيد جديدة من صفحة الدخول.'); });
  }, []);

  return <main dir="rtl" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20, background: '#0b0d12', color: '#f6f7fb', fontFamily: 'Arial,sans-serif' }}>
    <section style={{ maxWidth: 480, width: '100%', padding: 28, background: '#141821', border: '1px solid #293142', borderRadius: 14 }}>
      <strong style={{ color: '#e7b64b' }}>DZ LIVE MARKET</strong>
      <h1>تأكيد البريد الإلكتروني</h1>
      <p role="status" style={{ lineHeight: 1.9, color: failed ? '#ffb8bf' : '#c7cfdd' }}>{message}</p>
      {failed && <a href="/login" style={{ color: '#e7b64b' }}>العودة إلى تسجيل الدخول</a>}
    </section>
  </main>;
}
