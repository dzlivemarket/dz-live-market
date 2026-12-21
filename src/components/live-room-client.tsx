'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';

type ChatItem = { id: string; sender: string; text: string; createdAt?: string; isMine?: boolean };

type Props = {
  streamId: string;
  hostMode?: boolean;
  locale?: 'fr' | 'ar';
  moderationMode?: boolean;
};

export default function LiveRoomClient({ streamId, hostMode = false, locale = 'fr', moderationMode = false }: Props) {
  const videoRef = useRef<HTMLDivElement>(null);
  const roomRef = useRef<Room | null>(null);
  const audioEnabledRef = useRef(false);
  const streamEndedRef = useRef(false);
  const historyCursorRef = useRef<{ id: string; createdAt: string } | null>(null);
  const historyLoadingRef = useRef(false);
  const [connection, setConnection] = useState<'connecting' | 'connected' | 'reconnecting' | 'error' | 'ended'>('connecting');
  const [connectionAttempt, setConnectionAttempt] = useState(0);
  const [error, setError] = useState('');
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [message, setMessage] = useState('');
  const [cameraOn, setCameraOn] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [sending, setSending] = useState(false);

  const ar = locale === 'ar';
  const copy = {
    connecting: ar ? 'جارٍ الاتصال بالبث...' : 'Connexion au direct...',
    reconnecting: ar ? 'انقطع الاتصال مؤقتاً، جارٍ إعادة الاتصال...' : 'Connexion interrompue, reconnexion en cours...',
    retry: ar ? 'إعادة المحاولة' : 'Réessayer',
    connected: ar ? 'متصل بالبث المباشر' : 'Connecté au direct',
    failed: ar ? 'تعذر الاتصال بالبث. تحقق من إعدادات البث أو أعد المحاولة.' : 'Connexion impossible. Vérifiez la configuration du direct ou réessayez.',
    chat: ar ? 'الدردشة المباشرة' : 'Chat en direct',
    placeholder: ar ? 'اكتب رسالة...' : 'Écrire un message...',
    send: ar ? 'إرسال' : 'Envoyer',
    camera: ar ? 'الكاميرا' : 'Caméra',
    microphone: ar ? 'الميكروفون' : 'Microphone',
    host: ar ? 'أنت تبث الآن' : 'Vous êtes en direct',
    viewer: ar ? 'أنت تشاهد البث' : 'Vous regardez le direct',
    report: ar ? 'تبليغ' : 'Signaler',
    hide: ar ? 'إخفاء' : 'Masquer',
    reported: ar ? 'تم إرسال التبليغ.' : 'Signalement envoyé.',
    cameraPermission: ar ? 'لم نتمكن من تشغيل الكاميرا. تحقق من الإذن أو اتصال الجهاز.' : 'Caméra inaccessible. Vérifiez les autorisations ou la connexion du périphérique.',
    microphonePermission: ar ? 'لم نتمكن من تشغيل الميكروفون. تحقق من الإذن أو اتصال الجهاز.' : 'Microphone inaccessible. Vérifiez les autorisations ou la connexion du périphérique.',
    deviceUnavailable: ar ? 'الجهاز غير متاح حالياً. تحقق من توصيله وعدم استخدامه من تطبيق آخر.' : 'Périphérique indisponible. Vérifiez sa connexion et qu’aucune autre application ne l’utilise.',
    enableSound: ar ? 'تشغيل صوت البث' : 'Activer le son',
    soundEnabled: ar ? 'الصوت مفعّل' : 'Son activé',
    soundError: ar ? 'تعذر تشغيل الصوت. اضغط مرة أخرى للسماح بتشغيله.' : 'Impossible de démarrer le son. Appuyez à nouveau pour autoriser la lecture.',
    ended: ar ? 'انتهى هذا البث المباشر.' : 'Ce direct est terminé.',
  };

  useEffect(() => {
    let active = true;
    let currentRoom: Room | null = null;

    async function connect() {
      streamEndedRef.current = false;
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
          track.detach().forEach(existing => existing.remove());
          const element = track.attach();
          if (element instanceof HTMLVideoElement) {
            element.autoplay = true;
            element.playsInline = true;
            element.muted = hostMode;
            element.className = 'h-full w-full object-contain';
          } else {
            element.autoplay = true;
            if (element instanceof HTMLAudioElement) {
              element.muted = !audioEnabledRef.current;
            }
          }
          videoRef.current?.appendChild(element);
        };

        currentRoom.on(RoomEvent.TrackSubscribed, (track) => attachTrack(track));
        currentRoom.on(RoomEvent.TrackUnsubscribed, (track) => {
          track.detach().forEach(element => element.remove());
        });
        currentRoom.on(RoomEvent.Reconnecting, () => {
          if (!active) return;
          setConnection('reconnecting');
          setError('');
        });
        currentRoom.on(RoomEvent.Reconnected, () => {
          if (!active) return;
          if (hostMode) {
            currentRoom?.localParticipant.videoTrackPublications.forEach(publication => {
              if (publication.track) attachTrack(publication.track);
            });
          }
          setConnection('connected');
          setError('');
        });
        currentRoom.on(RoomEvent.Disconnected, (reason) => {
          if (!active) return;
          currentRoom?.localParticipant.trackPublications.forEach(publication => {
            publication.track?.detach().forEach(element => element.remove());
          });
          currentRoom?.remoteParticipants.forEach(participant => {
            participant.trackPublications.forEach(publication => {
              publication.track?.detach().forEach(element => element.remove());
            });
          });
          videoRef.current?.querySelectorAll('video, audio').forEach(element => element.remove());
          setCameraOn(false);
          setMicOn(false);
          if (streamEndedRef.current) {
            setConnection('ended');
            setError('');
            return;
          }
          setConnection('error');
          setError(reason ? String(reason) : 'LIVE_CONNECTION_DISCONNECTED');
        });
        currentRoom.on(RoomEvent.DataReceived, (data, participant) => {
          try {
            const parsed = JSON.parse(new TextDecoder().decode(data));
            if (parsed?.type === 'chat_hidden' && typeof parsed.id === 'string') {
              setMessages(previous => previous.filter(existing => existing.id !== parsed.id));
              return;
            }
            if (parsed?.type !== 'chat' || typeof parsed.text !== 'string') return;
            const text = parsed.text.trim().slice(0, 500);
            if (!text) return;
            const item: ChatItem = {
              id: typeof parsed.id === 'string' ? parsed.id : `${Date.now()}-${Math.random()}`,
              sender: typeof parsed.sender === 'string' ? parsed.sender.slice(0, 60) : (participant?.identity?.slice(0, 14) || 'Guest'),
              text,
              createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : undefined,
            };
            setMessages(previous => previous.some(existing => existing.id === item.id) ? previous : [...previous.slice(-99), item]);
          } catch {
            // Ignore malformed data packets.
          }
        });

        await currentRoom.connect(payload.serverUrl, payload.token);
        if (!active) {
          await currentRoom.disconnect();
          return;
        }

        setConnection('connected');
        setError('');

        if (hostMode) {
          try {
            await currentRoom.localParticipant.setCameraEnabled(true);
            if (!active) return;
            setCameraOn(true);
            currentRoom.localParticipant.videoTrackPublications.forEach(publication => {
              if (publication.track) attachTrack(publication.track);
            });
          } catch (cause) {
            if (!active) return;
            setCameraOn(false);
            const name = cause instanceof Error ? cause.name : '';
            setError(name === 'NotAllowedError' || name === 'PermissionDeniedError'
              ? copy.cameraPermission
              : name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'NotReadableError'
                ? copy.deviceUnavailable
                : copy.cameraPermission);
          }

          try {
            await currentRoom.localParticipant.setMicrophoneEnabled(true);
            if (!active) return;
            setMicOn(true);
          } catch (cause) {
            if (!active) return;
            setMicOn(false);
            const name = cause instanceof Error ? cause.name : '';
            setError(name === 'NotAllowedError' || name === 'PermissionDeniedError'
              ? copy.microphonePermission
              : name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'NotReadableError'
                ? copy.deviceUnavailable
                : copy.microphonePermission);
          }
        }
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
  }, [streamId, hostMode, connectionAttempt]);

  useEffect(() => {
    if (connection === 'ended') return;
    let active = true;
    historyCursorRef.current = null;
    historyLoadingRef.current = false;
    const loadHistory = async () => {
      if (historyLoadingRef.current) return;
      historyLoadingRef.current = true;
      try {
        const cursor = historyCursorRef.current;
        const query = cursor
          ? `?afterId=${encodeURIComponent(cursor.id)}&afterCreatedAt=${encodeURIComponent(cursor.createdAt)}`
          : '';
        const response = await fetch(`/api/streams/${encodeURIComponent(streamId)}/messages${query}`, { cache: 'no-store' });
        if (!response.ok) return;
        const payload = await response.json();
        if (!active || !Array.isArray(payload.messages) || payload.messages.length === 0) return;
        const incoming = payload.messages as ChatItem[];
        const last = incoming[incoming.length - 1];
        if (last?.id && last.createdAt) {
          historyCursorRef.current = { id: last.id, createdAt: last.createdAt };
        }
        setMessages(previous => {
          const merged = new Map(previous.map(item => [item.id, item]));
          incoming.forEach(item => merged.set(item.id, { ...merged.get(item.id), ...item }));
          return Array.from(merged.values())
            .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || '') || a.id.localeCompare(b.id))
            .slice(-100);
        });
      } catch { /* Keep the live connection usable during temporary history failures. */ }
      finally { historyLoadingRef.current = false; }
    };
    void loadHistory();
    const interval = window.setInterval(() => { void loadHistory(); }, 7000);
    return () => { active = false; window.clearInterval(interval); };
  }, [streamId, connection]);

  useEffect(() => {
    if (connection === 'ended') return;
    let active = true;
    const checkStreamStatus = async () => {
      try {
        const response = await fetch(`/api/streams/${encodeURIComponent(streamId)}/status`, {
          cache: 'no-store',
          credentials: 'same-origin',
        });
        if (response.status === 404) {
          if (!active) return;
          streamEndedRef.current = true;
          setConnection('ended');
          setError('');
          await roomRef.current?.disconnect();
          return;
        }
        if (!response.ok) return;
        const payload = await response.json();
        if (!active || payload.status === 'LIVE') return;
        streamEndedRef.current = true;
        setConnection('ended');
        setError('');
        await roomRef.current?.disconnect();
      } catch {
        // A temporary status-check failure must not interrupt a healthy live session.
      }
    };
    void checkStreamStatus();
    const interval = window.setInterval(() => { void checkStreamStatus(); }, 5000);
    return () => { active = false; window.clearInterval(interval); };
  }, [streamId, connection]);

  const sendMessage = useCallback(async () => {
    const room = roomRef.current;
    const text = message.trim();
    if (!room || connection !== 'connected' || !text || sending) return;
    setSending(true);
    try {
      const response = await fetch(`/api/streams/${encodeURIComponent(streamId)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: text.slice(0, 500) }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'CHAT_SEND_FAILED');
      const item: ChatItem = { ...payload.message, isMine: true };
      setMessages(previous => previous.some(existing => existing.id === item.id) ? previous : [...previous.slice(-99), item]);
      setMessage('');
      // The API broadcasts persisted messages through the LiveKit server.
      // Participants never need client-side data-publish permission for chat.
    } catch {
      setError(ar ? 'تعذر إرسال الرسالة.' : 'Impossible d’envoyer le message.');
    } finally {
      setSending(false);
    }
  }, [message, sending, streamId, connection]);

  const reportMessage = useCallback(async (messageId: string) => {
    try {
      const response = await fetch(`/api/streams/${encodeURIComponent(streamId)}/messages/${encodeURIComponent(messageId)}/report`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Inappropriate live chat message' }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'REPORT_FAILED');
      setError(copy.reported);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'REPORT_FAILED');
    }
  }, [streamId, copy.reported]);

  const hideMessage = useCallback(async (messageId: string) => {
    try {
      const response = await fetch(`/api/streams/${encodeURIComponent(streamId)}/messages/${encodeURIComponent(messageId)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isHidden: true }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'MODERATION_FAILED');
      setMessages(previous => previous.filter(item => item.id !== messageId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'MODERATION_FAILED');
    }
  }, [streamId]);

  const enableSound = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    audioEnabledRef.current = true;
    const audioElements = videoRef.current?.querySelectorAll('audio') ?? [];
    try {
      await room.startAudio();
      await Promise.all(Array.from(audioElements).map(async element => {
        element.muted = false;
        await element.play();
      }));
      setAudioEnabled(true);
      setError('');
    } catch {
      audioEnabledRef.current = false;
      setAudioEnabled(false);
      audioElements.forEach(element => { element.muted = true; });
      setError(copy.soundError);
    }
  }, [copy.soundError]);

  const toggleCamera = useCallback(async () => {
    const room = roomRef.current;
    if (!room || !hostMode || connection !== 'connected') return;
    const next = !cameraOn;
    try {
      await room.localParticipant.setCameraEnabled(next);
      setCameraOn(next);
      setError('');
      if (next) {
        room.localParticipant.videoTrackPublications.forEach(publication => {
          if (publication.track) {
            publication.track.detach().forEach(existing => existing.remove());
            const element = publication.track.attach();
            if (element instanceof HTMLVideoElement) {
              element.autoplay = true;
              element.playsInline = true;
              element.muted = true;
              element.className = 'h-full w-full object-contain';
            }
            videoRef.current?.appendChild(element);
          }
        });
      } else {
        room.localParticipant.videoTrackPublications.forEach(publication => {
          publication.track?.detach().forEach(element => element.remove());
        });
      }
    } catch (cause) {
      const name = cause instanceof Error ? cause.name : '';
      setError(name === 'NotAllowedError' || name === 'PermissionDeniedError'
        ? copy.cameraPermission
        : name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'NotReadableError'
          ? copy.deviceUnavailable
          : copy.cameraPermission);
    }
  }, [cameraOn, hostMode, connection, copy.cameraPermission, copy.deviceUnavailable]);

  const toggleMic = useCallback(async () => {
    const room = roomRef.current;
    if (!room || !hostMode || connection !== 'connected') return;
    const next = !micOn;
    try {
      await room.localParticipant.setMicrophoneEnabled(next);
      setMicOn(next);
      setError('');
    } catch (cause) {
      const name = cause instanceof Error ? cause.name : '';
      setError(name === 'NotAllowedError' || name === 'PermissionDeniedError'
        ? copy.microphonePermission
        : name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'NotReadableError'
          ? copy.deviceUnavailable
          : copy.microphonePermission);
    }
  }, [micOn, hostMode, connection, copy.microphonePermission, copy.deviceUnavailable]);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]" dir={ar ? 'rtl' : 'ltr'}>
      <section className="space-y-3">
        <div className="relative aspect-video overflow-hidden rounded-2xl bg-black">
          <div ref={videoRef} className="absolute inset-0 flex items-center justify-center [&_video]:h-full [&_video]:w-full [&_video]:object-contain" />
          {connection !== 'connected' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/90 p-6 text-center text-white">
              {connection !== 'error' && connection !== 'ended' && <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/30 border-t-white" />}
              <p>{connection === 'connecting' ? copy.connecting : connection === 'reconnecting' ? copy.reconnecting : connection === 'ended' ? copy.ended : copy.failed}</p>
              {error && <p className="text-xs text-slate-400">{error}</p>}
              {connection === 'error' && (
                <button type="button" onClick={() => {
                  setError('');
                  setConnection('connecting');
                  setConnectionAttempt(value => value + 1);
                }} className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950">
                  {copy.retry}
                </button>
              )}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm">
            <span className={connection === 'connected' ? 'h-2.5 w-2.5 rounded-full bg-red-500' : 'h-2.5 w-2.5 rounded-full bg-amber-500'} />
            <span>{connection === 'connected' ? (hostMode ? copy.host : copy.viewer) : connection === 'reconnecting' ? copy.reconnecting : connection === 'ended' ? copy.ended : copy.connecting}</span>
          </div>
          {!hostMode && (
            <button type="button" onClick={() => void enableSound()} className="rounded-lg border px-3 py-2 text-sm">
              {audioEnabled ? copy.soundEnabled : copy.enableSound}
            </button>
          )}
          {hostMode && (
            <div className="flex gap-2">
              <button type="button" disabled={connection !== 'connected'} onClick={() => void toggleCamera()} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50">
                {copy.camera}: {cameraOn ? 'ON' : 'OFF'}
              </button>
              <button type="button" disabled={connection !== 'connected'} onClick={() => void toggleMic()} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50">
                {copy.microphone}: {micOn ? 'ON' : 'OFF'}
              </button>
            </div>
          )}
        </div>
      </section>

      <aside className="flex min-h-[420px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 p-4 font-semibold dark:border-slate-800">{copy.chat}</div>
        {error && connection === 'connected' && <p role="status" className="border-b border-slate-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-slate-800 dark:bg-amber-950 dark:text-amber-100">{error}</p>}
        <div className="flex-1 space-y-3 overflow-y-auto p-3" aria-live="polite">
          {messages.length === 0 && <p className="text-sm text-slate-500">{ar ? 'لا توجد رسائل بعد.' : 'Aucun message pour le moment.'}</p>}
          {messages.map(item => (
            <div key={item.id} className="rounded-lg bg-slate-50 p-2 text-sm dark:bg-slate-800">
              <div className="mb-1 text-xs font-semibold text-slate-500">{item.sender}</div>
              <p className="break-words">{item.text}</p>
              <div className="mt-2 flex justify-end gap-3">
                {!moderationMode && !item.isMine && <button type="button" onClick={() => void reportMessage(item.id)} className="text-xs text-slate-500 underline">{copy.report}</button>}
                {moderationMode && <button type="button" onClick={() => void hideMessage(item.id)} className="text-xs font-semibold text-red-600 underline">{copy.hide}</button>}
              </div>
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
