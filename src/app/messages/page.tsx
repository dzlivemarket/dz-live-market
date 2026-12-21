'use client';

import { useCallback, useEffect, useState } from 'react';
import NotificationCenter from '@/components/notification-center';

type Conversation = {
  id: string; orderId: string; orderNumber: string; orderStatus: string;
  counterpartNameFr: string; counterpartNameAr: string; lastMessage: { body: string; createdAt: string; isMine: boolean } | null;
  unreadCount: number; lastMessageAt: string;
};
type Message = { id: string; body: string; senderId?: string; senderName?: string; isMine: boolean; createdAt: string; readAt?: string | null };
const button: React.CSSProperties = { border: '1px solid #394254', borderRadius: 9, padding: '10px 13px', background: '#202635', color: '#f6f7fb', cursor: 'pointer', fontWeight: 700 };

export default function MessagesPage() {
  const [locale, setLocale] = useState<'fr' | 'ar'>('fr');
  const ar = locale === 'ar';
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [orderId, setOrderId] = useState('');
  const [draft, setDraft] = useState('');
  const [initialDraft, setInitialDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const t = ar ? {
    title: 'الرسائل الخاصة', subtitle: 'محادثات آمنة مرتبطة بطلباتك فقط.',
    inbox: 'المحادثات', empty: 'لا توجد محادثات بعد.', select: 'اختر محادثة لعرض الرسائل.',
    order: 'الطلب', send: 'إرسال', sending: 'جارٍ الإرسال…', placeholder: 'اكتب رسالتك…',
    start: 'بدء المحادثة', first: 'اكتب رسالة للبائع أو الزبون لبدء المحادثة.',
    firstPlaceholder: 'رسالتك الأولى…', loading: 'جارٍ التحميل…',
    loadError: 'تعذر تحميل الرسائل.', sendError: 'تعذر إرسال الرسالة. حاول مجدداً.',
    limit: 'الرسالة طويلة جداً (الحد 2000 حرف).', refresh: 'تحديث',
  } : {
    title: 'Messages privés', subtitle: 'Conversations sécurisées liées uniquement à vos commandes.',
    inbox: 'Conversations', empty: 'Aucune conversation pour le moment.', select: 'Choisissez une conversation.',
    order: 'Commande', send: 'Envoyer', sending: 'Envoi…', placeholder: 'Écrivez votre message…',
    start: 'Démarrer la conversation', first: 'Envoyez un premier message au vendeur ou au client.',
    firstPlaceholder: 'Votre premier message…', loading: 'Chargement…',
    loadError: 'Impossible de charger les messages.', sendError: 'Échec de l’envoi. Réessayez.',
    limit: 'Message trop long (2000 caractères maximum).', refresh: 'Actualiser',
  };

  const loadInbox = useCallback(async () => {
    try {
      const response = await fetch('/api/messages', { cache: 'no-store' });
      if (!response.ok) throw new Error('LOAD');
      const data = await response.json() as { conversations: Conversation[] };
      setConversations(data.conversations || []);
      const requestedId = new URLSearchParams(window.location.search).get('conversationId');
      if (requestedId && data.conversations.some(item => item.id === requestedId)) setActiveId(requestedId);
    } catch { setError(t.loadError); }
    finally { setLoading(false); }
  }, [t.loadError]);

  const loadMessages = useCallback(async (id: string) => {
    if (!id) return;
    try {
      const response = await fetch('/api/messages/' + encodeURIComponent(id), { cache: 'no-store' });
      if (!response.ok) throw new Error('LOAD');
      const data = await response.json() as { messages: Message[] };
      setMessages(data.messages || []);
      await fetch('/api/messages/' + encodeURIComponent(id), {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markRead: true }),
      });
      setConversations(current => current.map(item => item.id === id ? { ...item, unreadCount: 0 } : item));
    } catch { setError(t.loadError); }
  }, [t.loadError]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setOrderId(params.get('orderId') || '');
    void loadInbox();
    const timer = window.setInterval(() => { void loadInbox(); }, 10000);
    return () => window.clearInterval(timer);
  }, [loadInbox]);

  useEffect(() => {
    if (!activeId) return;
    void loadMessages(activeId);
    const timer = window.setInterval(() => { void loadMessages(activeId); }, 4000);
    return () => window.clearInterval(timer);
  }, [activeId, loadMessages]);

  async function sendMessage(first = false) {
    const body = (first ? initialDraft : draft).trim();
    if (!body || sending) return;
    if (body.length > 2000) { setError(t.limit); return; }
    setSending(true); setError('');
    try {
      const response = await fetch(first ? '/api/messages' : '/api/messages/' + encodeURIComponent(activeId), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(first ? { orderId, body } : { body }),
      });
      if (!response.ok) throw new Error('SEND');
      const data = await response.json() as { conversationId?: string; message?: Message };
      if (first && data.conversationId) {
        setOrderId('');
        setInitialDraft('');
        await loadInbox();
        setActiveId(data.conversationId);
      } else {
        setDraft('');
        await loadMessages(activeId);
        await loadInbox();
      }
    } catch { setError(t.sendError); }
    finally { setSending(false); }
  }

  const active = conversations.find(item => item.id === activeId);
  return <main dir={ar ? 'rtl' : 'ltr'} style={{ minHeight: '100vh', background: '#0b0d12', color: '#f6f7fb', padding: '22px 14px 48px', fontFamily: 'Arial,sans-serif' }}>
    <div style={{ maxWidth: 1100, margin: '0 auto' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
        <div><div style={{ color: '#e7b64b', fontSize: 12, fontWeight: 800 }}>DZ LIVE MARKET</div><h1 style={{ margin: '7px 0' }}>{t.title}</h1><p style={{ color: '#9299a8', margin: 0 }}>{t.subtitle}</p></div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><NotificationCenter locale={locale} /><button style={button} onClick={() => setLocale(ar ? 'fr' : 'ar')}>{ar ? 'Français' : 'العربية'}</button><a href="/shop" style={{ ...button, textDecoration: 'none' }}>{ar ? 'السوق' : 'Marché'}</a></div>
      </header>
      {error && <p role="alert" style={{ background: '#482329', padding: 11, borderRadius: 8 }}>{error}</p>}
      {orderId && <section style={{ background: '#141821', border: '1px solid #394254', borderRadius: 12, padding: 15, marginBottom: 14 }}>
        <strong>{t.start} · {t.order}</strong><p style={{ color: '#aeb5c3', fontSize: 13 }}>{t.first}</p>
        <form onSubmit={e => { e.preventDefault(); void sendMessage(true); }} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input value={initialDraft} onChange={e => setInitialDraft(e.target.value)} maxLength={2000} placeholder={t.firstPlaceholder} style={{ flex: '1 1 260px', minWidth: 0, background: '#0e121a', border: '1px solid #394254', borderRadius: 8, padding: 11, color: 'white' }} />
          <button disabled={sending || !initialDraft.trim()} style={{ ...button, background: '#e7b64b', color: '#171717' }}>{sending ? t.sending : t.start}</button>
        </form>
      </section>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,320px),1fr))', gap: 14 }}>
        <aside style={{ background: '#141821', border: '1px solid #293142', borderRadius: 12, padding: 12 }}>
          <h2 style={{ fontSize: 16, margin: '4px 0 12px' }}>{t.inbox}</h2>
          {loading ? <p>{t.loading}</p> : conversations.length === 0 ? <p style={{ color: '#aeb5c3', fontSize: 13 }}>{t.empty}</p> :
            <div style={{ display: 'grid', gap: 7 }}>{conversations.map(item => <button key={item.id} onClick={() => setActiveId(item.id)} style={{ textAlign: ar ? 'right' : 'left', border: activeId === item.id ? '1px solid #e7b64b' : '1px solid #30394a', borderRadius: 9, background: activeId === item.id ? '#252c3a' : '#0e121a', color: 'white', padding: 11, cursor: 'pointer' }}>
              <strong style={{ display: 'block' }}>{ar ? item.counterpartNameAr : item.counterpartNameFr}</strong>
              <small style={{ color: '#e7b64b' }}>{t.order} {item.orderNumber}</small>
              <span style={{ display: 'block', color: '#aeb5c3', fontSize: 12, marginTop: 5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.lastMessage?.body || ''}</span>
              {item.unreadCount > 0 && <small style={{ color: '#e7b64b' }}>{item.unreadCount}</small>}
            </button>)}</div>}
        </aside>
        <section style={{ minHeight: 430, display: 'flex', flexDirection: 'column', background: '#141821', border: '1px solid #293142', borderRadius: 12, padding: 12 }}>
          {active ? <>
            <div style={{ borderBottom: '1px solid #30394a', padding: '5px 4px 12px' }}><strong>{ar ? active.counterpartNameAr : active.counterpartNameFr}</strong><div style={{ color: '#aeb5c3', fontSize: 12 }}>{t.order} {active.orderNumber}</div></div>
            <div aria-live="polite" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8, padding: '14px 2px', overflowY: 'auto', maxHeight: 470 }}>
              {messages.map(message => <div key={message.id} style={{ alignSelf: message.isMine ? 'flex-end' : 'flex-start', maxWidth: '85%', background: message.isMine ? '#4a3b1b' : '#252c3a', borderRadius: 10, padding: '9px 11px' }}>
                <div style={{ fontSize: 13, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{message.body}</div>
                <small style={{ color: '#c1c5ce', display: 'block', marginTop: 5 }}>{new Date(message.createdAt).toLocaleString(ar ? 'ar-DZ' : 'fr-DZ')}</small>
              </div>)}
            </div>
            <form onSubmit={e => { e.preventDefault(); void sendMessage(); }} style={{ display: 'flex', gap: 8, borderTop: '1px solid #30394a', paddingTop: 12 }}>
              <input value={draft} onChange={e => setDraft(e.target.value)} maxLength={2000} placeholder={t.placeholder} style={{ flex: 1, minWidth: 0, background: '#0e121a', border: '1px solid #394254', borderRadius: 8, padding: 11, color: 'white' }} />
              <button disabled={sending || !draft.trim()} style={{ ...button, background: '#e7b64b', color: '#171717' }}>{sending ? t.sending : t.send}</button>
            </form>
          </> : <div style={{ margin: 'auto', color: '#aeb5c3', textAlign: 'center' }}>{t.select}</div>}
        </section>
      </div>
    </div>
  </main>;
}
