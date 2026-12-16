import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Loader2, PhoneOff } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';

// Video server. The public Jitsi server is free and needs no account.
// For production, set VITE_JITSI_DOMAIN in frontend/.env to your own Jitsi server.
const JITSI_DOMAIN = import.meta.env.VITE_JITSI_DOMAIN || 'meet.jit.si';

// Loads Jitsi's script once and resolves when window.JitsiMeetExternalAPI is ready
function loadJitsiScript(domain) {
  return new Promise((resolve, reject) => {
    if (window.JitsiMeetExternalAPI) return resolve();
    const existing = document.getElementById('jitsi-external-api');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Could not load the call service.')));
      return;
    }
    const script = document.createElement('script');
    script.id = 'jitsi-external-api';
    script.src = `https://${domain}/external_api.js`;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not load the call service. Check your internet connection.'));
    document.body.appendChild(script);
  });
}

// Full-screen voice / video call for one emergency request.
// Opened with navigateTo('call', { id: <emergency id>, mode: 'audio' | 'video', back: <page to return to> }).
export default function CallPage() {
  const { pageParams, navigateTo, homeFor, user } = useAuth();
  const id = pageParams?.id;
  const mode = pageParams?.mode === 'audio' ? 'audio' : 'video';
  const backPage = pageParams?.back || homeFor(user?.role);
  const backParams = pageParams?.backParams || {};

  const containerRef = useRef(null);   // the div Jitsi draws into
  const apiRef = useRef(null);         // the Jitsi instance, kept so we can dispose it
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const ringId = pageParams?.ringId;   // set when this person started the call (not when they joined a ring)

  const leave = () => navigateTo(backPage, backParams);

  useEffect(() => {
    let cancelled = false;

    async function start() {
      try {
        // 1. Ask our backend for this request's private room (it checks the user is allowed in)
        const room = await api.getCallRoom(id);
        // 2. Load the Jitsi script
        await loadJitsiScript(JITSI_DOMAIN);
        if (cancelled || !containerRef.current) return;

        // 3. Start the call inside our container
        const jitsi = new window.JitsiMeetExternalAPI(JITSI_DOMAIN, {
          roomName: room.room,
          parentNode: containerRef.current,
          width: '100%',
          height: '100%',
          userInfo: { displayName: room.display_name },
          configOverwrite: {
            prejoinPageEnabled: false,          // join straight away (older Jitsi servers)
            prejoinConfig: { enabled: false },  // join straight away (current Jitsi servers)
            disableDeepLinking: true,           // do not push the mobile app
            startAudioOnly: mode === 'audio',   // voice call: no video at all
            startWithVideoMuted: mode === 'audio',
            subject: room.subject,
          },
          interfaceConfigOverwrite: { MOBILE_APP_PROMO: false },
        });
        apiRef.current = jitsi;
        jitsi.addListener('readyToClose', leave);   // user pressed the hang-up button
        setLoading(false);
      } catch (e) {
        if (!cancelled) { setError(e.message || 'Could not start the call.'); setLoading(false); }
      }
    }

    if (!id) { setError('No request selected.'); setLoading(false); } else start();

    // Always close the call when leaving this page
    return () => {
      cancelled = true;
      // The caller is leaving: stop ringing everyone else
      if (ringId) api.endCallRing(ringId).catch(() => {});
      try { apiRef.current?.dispose(); } catch (e) { /* already closed */ }
      apiRef.current = null;
    };
  }, [id, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: '#0b1220' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 16px', background: 'var(--surface)', borderBottom: '1px solid var(--border)' }}>
        <button type="button" onClick={leave}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', color: 'var(--text-2)', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
          <ArrowLeft size={15} /> Back
        </button>
        <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>
          {mode === 'audio' ? 'Voice call' : 'Video call'}
        </div>
        <button type="button" onClick={leave} className="btn-outline"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px', borderRadius: 8, fontSize: 12.5, color: 'var(--red-text)' }}>
          <PhoneOff size={14} /> End call
        </button>
      </div>

      <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        {loading && !error && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, color: '#fff', fontSize: 14 }}>
            <Loader2 size={18} className="animate-spin" /> Connecting…
          </div>
        )}
        {error && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, color: '#fff', padding: 24, textAlign: 'center' }}>
            <div style={{ fontSize: 15, fontWeight: 700 }}>{error}</div>
            <button type="button" className="btn-outline" onClick={leave} style={{ padding: '9px 16px', borderRadius: 8 }}>Go back</button>
          </div>
        )}
        <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} />
      </div>
    </div>
  );
}
