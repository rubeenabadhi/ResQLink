import React from 'react';
import { Mic, Video, MessageSquare } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';

const TONES = {
  audio: { bg: '#16a34a', shadow: 'rgba(22,163,74,0.35)' },
  chat: { bg: '#0d9488', shadow: 'rgba(13,148,136,0.35)' },
  video: { bg: '#2563eb', shadow: 'rgba(37,99,235,0.35)' },
};

// Inline style for a call button. Also used by the volunteer page tiles so every call button looks the same.
//   mode    : 'audio' | 'video'
//   enabled : false = greyed out
export function callButtonStyle(mode, enabled) {
  const t = TONES[mode];
  return enabled
    ? { background: t.bg, color: '#fff', border: 'none', boxShadow: `0 4px 12px ${t.shadow}`, cursor: 'pointer', fontWeight: 800 }
    : { background: 'var(--surface-2, #e5e7eb)', color: 'var(--text-3, #94a3b8)', border: '1px solid var(--border, #d1d5db)', boxShadow: 'none', cursor: 'not-allowed', fontWeight: 700, opacity: 0.8 };
}

// Rings the other people first (they see an Incoming Call banner), then opens the call page.
// If ringing fails the call still opens, the person can wait in the room.
export async function ringAndOpenCall(navigateTo, { emergencyId, mode, back, backParams }) {
  let ringId = null;
  try { ringId = (await api.ringCall(emergencyId, mode)).id; } catch (e) { /* call still opens */ }
  navigateTo('call', { id: emergencyId, mode, back, backParams, ringId });
}

// Voice + Video call buttons for one emergency request.
//   emergencyId : id of the request
//   enabled     : true once a volunteer is confirmed (the backend checks this again)
//   back        : page to return to after the call, e.g. 'request-details'
//   backParams  : params for that page, e.g. { id }
export default function CallButtons({ emergencyId, enabled, back, backParams, onChat, reason = 'Available after a volunteer is assigned' }) {
  const { navigateTo } = useAuth();
  const start = (mode) => ringAndOpenCall(navigateTo, { emergencyId, mode, back, backParams });

  const base = { flex: '1 1 110px', padding: '11px 14px', borderRadius: 10, fontSize: 13.5, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 };

  return (
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
      <button type="button" disabled={!enabled} title={enabled ? 'Start a voice call' : reason}
        onClick={() => start('audio')} style={{ ...base, ...callButtonStyle('audio', enabled) }}>
        <Mic size={16} /> Voice call
      </button>
      {onChat && (
        <button type="button" disabled={!enabled} title={enabled ? 'Open request chat' : reason}
          onClick={onChat} style={{ ...base, ...callButtonStyle('chat', enabled) }}>
          <MessageSquare size={16} /> Chat
        </button>
      )}
      <button type="button" disabled={!enabled} title={enabled ? 'Start a video call' : reason}
        onClick={() => start('video')} style={{ ...base, ...callButtonStyle('video', enabled) }}>
        <Video size={16} /> Video call
      </button>
    </div>
  );
}
