import React, { useEffect, useRef, useState } from 'react';
import { Phone, Video, PhoneOff, Volume2, VolumeX } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';
import useUserNotificationSocket from '../hooks/useUserNotificationSocket';

// The WebSocket below (see useUserNotificationSocket.js) is what actually makes a ring show
// up instantly now — this interval only exists as the slow, "just in case the socket is
// down" safety net, so it can stay long without anyone waiting on it.
const POLL_MS = 25000;
const RING_REPEAT_MS = 2500;

function ensureAudioCtx(ctxRef) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!ctxRef.current) ctxRef.current = new Ctx();
  if (ctxRef.current.state === 'suspended') {
    ctxRef.current.resume().catch(() => {});
  }
  return ctxRef.current;
}

function playRing(ctxRef) {
  try {
    const ctx = ensureAudioCtx(ctxRef);
    if (!ctx || ctx.state !== 'running') return;
    [0, 0.25, 0.55, 0.8].forEach((delay, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = i % 2 === 0 ? 880 : 660;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + delay);
      osc.stop(ctx.currentTime + delay + 0.21);
    });
  } catch { /* audio blocked until user interaction */ }
}

export default function IncomingCallBanner() {
  const { user, currentPage, navigateTo, homeFor } = useAuth();
  const [calls, setCalls] = useState([]);
  const [muted, setMuted] = useState(false);
  const audioRef = useRef(null);
  const baseTitle = useRef(document.title);
  const pollRef = useRef(() => {});

  const loggedIn = !!user;
  const onCallPage = currentPage === 'call';

  useEffect(() => {
    if (!loggedIn) return undefined;
    const unlock = () => ensureAudioCtx(audioRef);
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [loggedIn]);

  useEffect(() => {
    if (!loggedIn || onCallPage) { setCalls([]); setMuted(false); pollRef.current = () => {}; return undefined; }
    let stopped = false;

    const poll = async () => {
      if (document.hidden) return;
      try {
        const list = await api.getIncomingCalls();
        if (stopped) return;
        setCalls(list);
        if (list.length === 0) setMuted(false);
      } catch { /* retry on next tick */ }
    };
    pollRef.current = poll;   // exposed so the WebSocket handler below can trigger an immediate re-fetch

    const onVisibility = () => {
      if (!document.hidden) poll();
    };

    poll();
    const timer = setInterval(poll, POLL_MS);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [loggedIn, onCallPage]);

  // The instant a call starts ringing for us, re-fetch right away instead of waiting for the
  // next slow POLL_MS tick (see useUserNotificationSocket.js's docstring — the poll above
  // stays running regardless, purely as a fallback for whenever this socket is down).
  useUserNotificationSocket(
    (msg) => { if (msg && msg.kind === 'incoming_call') pollRef.current(); },
    loggedIn && !onCallPage,
  );

  useEffect(() => {
    if (calls.length === 0 || muted) return undefined;
    playRing(audioRef);
    const timer = setInterval(() => playRing(audioRef), RING_REPEAT_MS);
    return () => clearInterval(timer);
  }, [calls.length, muted]);

  useEffect(() => {
    if (calls.length === 0) { document.title = baseTitle.current; return undefined; }
    let on = true;
    const timer = setInterval(() => {
      document.title = on ? `Incoming call - ${calls[0].caller_name}` : baseTitle.current;
      on = !on;
    }, 1000);
    return () => { clearInterval(timer); document.title = baseTitle.current; };
  }, [calls]);

  if (calls.length === 0) return null;

  const hide = (id) => {
    api.dismissCallRing(id).catch(() => {});
    setCalls((cur) => cur.filter((c) => c.id !== id));
  };
  const join = (c) => {
    hide(c.id);
    navigateTo('call', { id: c.emergency_id, mode: c.mode, back: homeFor(user?.role) });
  };

  return (
    <div style={{ position: 'fixed', top: 16, right: 16, zIndex: 9999, display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 'calc(100vw - 32px)' }}>
      {calls.map((c) => (
        <div key={c.id} role="alert"
          style={{ width: 320, maxWidth: '100%', background: '#0f172a', color: '#fff', borderRadius: 14, padding: 16, boxShadow: '0 12px 32px rgba(0,0,0,0.35)', border: '1px solid #22c55e' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 40, height: 40, borderRadius: 999, background: '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              {c.mode === 'audio' ? <Phone size={18} /> : <Video size={18} />}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 0.6, color: '#86efac' }}>
                INCOMING {c.mode === 'audio' ? 'VOICE' : 'VIDEO'} CALL
              </div>
              <div style={{ fontSize: 15, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.caller_name}</div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>Request {c.tracking_id}</div>
            </div>
            <button type="button" onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Unmute ring' : 'Mute ring'} title={muted ? 'Unmute ring' : 'Mute ring'}
              style={{ background: 'rgba(255,255,255,0.08)', border: 'none', color: '#cbd5e1', borderRadius: 8, width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
              {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <button type="button" onClick={() => hide(c.id)}
              style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '9px 10px', borderRadius: 8, border: '1px solid #475569', background: 'transparent', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
              <PhoneOff size={15} /> Decline
            </button>
            <button type="button" onClick={() => join(c)}
              style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '9px 10px', borderRadius: 8, border: 'none', background: '#16a34a', color: '#fff', fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>
              <Phone size={15} /> Join
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
