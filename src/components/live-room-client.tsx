'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';

type ChatItem = { id: string; sender: string; text: string };

type Props = {
  streamId: string;
  hostMode?: boolean;
  locale?: 'fr' | 'ar';
};

export default function LiveRoomClient({ streamId, hostMode = false, locale = 'fr' }: Props) {
  const videoRef = useRef<HTMLDivElement>(null);
  const roomRef = useRef<Room | null>(null);
  const [connection, setConnection] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [error, setError] = useState('');
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [message, setMessage] = useState('');
  const [cameraOn, setCameraOn] = useState(hostMode);
  const [micOn, setMicOn] = useState(hostMode);
  const [sending, setSending] = useState(false);

  const ar = locale === 'ar';
  const copy = {
    connecting: ar ? 'جارٍ الاتصال بالبث...' : 'Connexion au direct...',
    connected: ar ? 'متصل بالبث المباشر' : 'Connecté au direct',
    failed: ar ? 'تعذر الاتصال بالبث. تحقق من إعدادات البث أو أعد المحاولة.' : 'Connexion impossible. Vérifiez la configuration du direct ou réessayez.',
    chat: ar ? 'الدردشة المباشرة' : 'Chat en direct',
    placeholder: ar ? 'اكتب رسالة...' : 'Écrire un message...',
    send: ar ? 'إرسال' : 'Envoyer',
    camera: ar ? 'الكاميرا' : 'Caméra',
    microphone: ar ? 'الميكروفون' : 'Microphone',
    host: ar ? 'أنت تبث الآن' : 'Vous êtes en direct',
    viewer: ar ? 'أنت تشاهد البث' : 'Vous regardez le direct',
  };

  useEffect(() => {
    let active = true;
    let currentRoom: Room | null = null;

    async function connect() {
      try {
        const response = await fetch(`/api/streams/${encodeURIComponent(streamId)}/token`, {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'TOKEN_REQUEST_FAILED');
        if (!active) return;

        currentRoom = new Room({ adaptiveStream: true, dynacast: true });
        roomRef.current = currentRoom;

        const attachTrack = (track: Track) => {
          const element = track.attach();
          if (element instanceof HTMLVideoElement) {
            element.autoplay = true;
            element.playsInline = true;
            element.className = 'h-full w-full object-contain';
          } else {
            element.autoplay = true;
          }
          videoRef.current?.appendChild(element);
        };

        currentRoom.on(RoomEvent.TrackSubscribed, (track) => attachTrack(track));
        currentRoom.on(RoomEvent.TrackUnsubscribed, (track) => {
          track.detach().forEach(element => element.remove());
        });
        currentRoom.on(RoomEvent.DataReceived, (data, participant) => {
          try {
            const parsed = JSON.parse(new TextDecoder().decode(data));
            if (parsed?.type !== 'chat' || typeof parsed.text !== 'string') return;
            const text = parsed.text.trim().slice(0, 500);
            if (!text) return;
            setMessages(previous => [...previous.slice(-99), {
              id: `${Date.now()}-${Math.random()}`,
              sender: participant?.identity?.slice(0, 14) || 'Guest',
              text,
            }]);
          } catch {
            // Ignore malformed data packets.
          }
        });

        await currentRoom.connect(payload.serverUrl, payload.token);
        if (!active) {
          await currentRoom.disconnect();
          return;
        }

        if (hostMode) {
          await currentRoom.localParticipant.setCameraEnabled(true);
          await currentRoom.localParticipant.setMicrophoneEnabled(true);
          currentRoom.localParticipant.videoTrackPublications.forEach(publication => {
            if (publication.track) attachTrack(publication.track);
          });
        }
        setConnection('connected');
      } catch (cause) {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : 'CONNECTION_FAILED');
        setConnection('error');
      }
    }

    void connect();
    return () => {
      active = false;
      if (currentRoom) {
        currentRoom.removeAllListeners();
        void currentRoom.disconnect();
      }
      roomRef.current = null;
    };
  }, [streamId, hostMode]);

  const sendMessage = useCallback(async () => {
    const room = roomRef.current;
    const text = message.trim();
    if (!room || !text || sending) return;
    setSending(true);
    try {
      const data = new TextEncoder().encode(JSON.stringify({ type: 'chat', text: text.slice(0, 500) }));
      await room.localParticipant.publishData(data, { reliable: true, topic: 'chat' });
      setMessages(previous => [...previous.slice(-99), {
        id: `${Date.now()}-local`,
        sender: ar ? 'أنت' : 'Vous',
        text: text.slice(0, 500),
      }]);
      setMessage('');
    } catch {
      setError(ar ? 'تعذر إرسال الرسالة.' : 'Impossible d’envoyer le message.');
    } finally {
      setSending(false);
    }
  }, [message, sending, ar]);

  const toggleCamera = useCallback(async () => {
    const room = roomRef.current;
    if (!room || !hostMode) return;
    const next = !cameraOn;
    await room.localParticipant.setCameraEnabled(next);
    setCameraOn(next);
  }, [cameraOn, hostMode]);

  const toggleMic = useCallback(async () => {
    const room = roomRef.current;
    if (!room || !hostMode) return;
    const next = !micOn;
    await room.localParticipant.setMicrophoneEnabled(next);
    setMicOn(next);
  }, [micOn, hostMode]);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]" dir={ar ? 'rtl' : 'ltr'}>
      <section className="space-y-3">
        <div className="relative aspect-video overflow-hidden rounded-2xl bg-black">
          <div ref={videoRef} className="absolute inset-0 flex items-center justify-center [&_video]:h-full [&_video]:w-full [&_video]:object-contain" />
          {connection !== 'connected' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/90 p-6 text-center text-white">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              <p>{connection === 'connecting' ? copy.connecting : copy.failed}</p>
              {error && <p className="text-xs text-slate-400">{error}</p>}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm">
            <span className={connection === 'connected' ? 'h-2.5 w-2.5 rounded-full bg-red-500' : 'h-2.5 w-2.5 rounded-full bg-amber-500'} />
            <span>{connection === 'connected' ? (hostMode ? copy.host : copy.viewer) : copy.connecting}</span>
          </div>
          {hostMode && (
            <div className="flex gap-2">
              <button type="button" onClick={() => void toggleCamera()} className="rounded-lg border px-3 py-2 text-sm">
                {copy.camera}: {cameraOn ? 'ON' : 'OFF'}
              </button>
              <button type="button" onClick={() => void toggleMic()} className="rounded-lg border px-3 py-2 text-sm">
                {copy.microphone}: {micOn ? 'ON' : 'OFF'}
              </button>
            </div>
          )}
        </div>
      </section>

      <aside className="flex min-h-[420px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 p-4 font-semibold dark:border-slate-800">{copy.chat}</div>
        <div className="flex-1 space-y-3 overflow-y-auto p-3" aria-live="polite">
          {messages.length === 0 && <p className="text-sm text-slate-500">{ar ? 'لا توجد رسائل بعد.' : 'Aucun message pour le moment.'}</p>}
          {messages.map(item => (
            <div key={item.id} className="rounded-lg bg-slate-50 p-2 text-sm dark:bg-slate-800">
              <div className="mb-1 text-xs font-semibold text-slate-500">{item.sender}</div>
              <p className="break-words">{item.text}</p>
            </div>
          ))}
        </div>
        <form onSubmit={event => { event.preventDefault(); void sendMessage(); }} className="flex gap-2 border-t border-slate-200 p-3 dark:border-slate-800">
          <input value={message} onChange={event => setMessage(event.target.value)} maxLength={500} placeholder={copy.placeholder} className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm outline-none focus:border-amber-500 dark:border-slate-700" />
          <button type="submit" disabled={!message.trim() || sending || connection !== 'connected'} className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50">{copy.send}</button>
        </form>
      </aside>
    </div>
  );
}
