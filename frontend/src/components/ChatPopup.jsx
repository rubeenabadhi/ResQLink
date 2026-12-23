import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquare, Send, X, Lock } from 'lucide-react';
import { api } from '../api/client';
import useEmergencySocket from '../hooks/useEmergencySocket';

// New messages normally arrive instantly over the WebSocket (see useEmergencySocket below),
// which just tells us "something changed, go fetch" — it never carries the message body
// itself, so a chat thread the server would not let us read still never reaches this tab.
// These intervals are now only a slow safety net for whenever the socket is not connected
// (first load, a dropped connection still reconnecting, an older browser/proxy blocking
// WebSockets): much slower than before, since they rarely do the real work anymore.
const OPEN_MS = 20000;
const CLOSED_MS = 60000;

const ROLE_LABEL = { CITIZEN: 'Reporter', VOLUNTEER: 'Volunteer', ADMIN: 'Coordinator' };
const TAB_LABEL = { REPORTER: 'Reporter', TEAM: 'Team' };   // short tab names
const timeOf = (iso) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

// Floating chat for ONE emergency request: a round button at the bottom-right that opens a small chat window.
// There are two threads (the server decides who may see which):
//   REPORTER : the reporter and the volunteers. The coordinator can read it but not write.
//   TEAM     : the volunteers and the coordinator. The reporter never sees it.
// A person who can see only one thread gets a plain chat; a person who can see both gets two tabs.
// Unread counts come from the server (saved per person), so reading a thread clears it for good.
//   emergencyId : the request
//   title       : heading of the window, e.g. 'Chat with the response team'
//   openKey     : optional number; every time it changes (and is above 0) the window opens, so a page button can open the chat
export default function ChatPopup({ emergencyId, title = 'Request chat', openKey = 0 }) {
  const [open, setOpen] = useState(false);
  const [channels, setChannels] = useState([]);          // [{ key, label, can_send, open, unread }] from the server
  const [active, setActive] = useState(null);            // the thread being shown (null until the first reply)
  const [byChannel, setByChannel] = useState({});        // { REPORTER: [messages], TEAM: [messages] }
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const lastTime = useRef({});                           // newest message time we already have, per thread
  const openRef = useRef(open);
  const activeRef = useRef(active);
  const listRef = useRef(null);
  openRef.current = open;
  activeRef.current = active;

  const messages = (active && byChannel[active]) || [];
  const current = channels.find((c) => c.key === active);
  const canSend = !!(current && current.can_send);

  // Fetch what is new in the thread being shown; the reply also carries every thread's unread count
  const poll = useCallback(async () => {
    try {
      const ch = activeRef.current;
      const res = await api.getMessages(emergencyId, ch ? { channel: ch, after: lastTime.current[ch] } : {});
      // The thread on screen is being read right now, so it never shows an unread count while the window is open
      setChannels((res.channels || []).map((c) => (openRef.current && c.key === res.channel ? { ...c, unread: 0 } : c)));
      if (!ch) setActive(res.channel);                     // first reply: the server picks where this person starts
      if (res.results.length) {
        lastTime.current[res.channel] = res.results[res.results.length - 1].created_at;
        setByChannel((cur) => {
          const old = cur[res.channel] || [];
          const known = new Set(old.map((m) => m.id));
          return { ...cur, [res.channel]: [...old, ...res.results.filter((m) => !known.has(m.id))] };
        });
      }
    } catch { /* network hiccup: try again on the next tick */ }
  }, [emergencyId]);

  useEffect(() => {
    poll();
    const timer = setInterval(poll, open ? OPEN_MS : CLOSED_MS);
    return () => clearInterval(timer);
  }, [poll, open, active]);

  // Live push: the instant someone posts in this emergency's chat, re-fetch right away
  // instead of waiting for the slow poll above. `evt.data.channel` tells us which thread
  // changed; we always just re-poll (it is cheap, and 'poll' already only fetches what
  // this user is allowed to see), so there is no separate logic to keep in sync here.
  useEmergencySocket(emergencyId, (evt) => { if (evt.kind === 'chat') poll(); }, true);

  // A page button asked us to open
  useEffect(() => { if (openKey > 0) setOpen(true); }, [openKey]);

  // While the window shows a thread, that thread counts as read: tell the server, and zero its badge here
  const shownCount = messages.length;
  useEffect(() => {
    if (!open || !active) return;
    api.markChatRead(emergencyId, active).catch(() => {});
    setChannels((cur) => cur.map((c) => (c.key === active ? { ...c, unread: 0 } : c)));
  }, [open, active, shownCount, emergencyId]);

  useEffect(() => { if (open && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight; }, [messages, open, active]);

  // Badge on the round button = unread in every thread except the one currently on screen
  const unreadOf = (c) => (open && c.key === active ? 0 : c.unread || 0);
  const totalUnread = channels.reduce((n, c) => n + unreadOf(c), 0);

  const send = async (e) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || sending || !active) return;
    setSending(true); setError('');
    try {
      const sent = await api.sendMessage(emergencyId, body, active);
      lastTime.current[active] = sent.created_at;
      setByChannel((cur) => {
        const old = cur[active] || [];
        return { ...cur, [active]: old.some((m) => m.id === sent.id) ? old : [...old, sent] };
      });
      setText('');
    } catch (err) {
      setError(err.message || 'Could not send the message.');
    } finally { setSending(false); }
  };

  const onKey = (e) => { if (e.key === 'Enter' && !e.shiftKey) send(e); };   // Enter sends, Shift+Enter = new line

  const switchTo = (key) => { setActive(key); setError(''); };
  const unreadBadge = (n, small) => (n > 0 && (
    <span style={{ minWidth: small ? 16 : 20, height: small ? 16 : 20, padding: '0 5px', borderRadius: 999, background: '#dc2626', color: '#fff', fontSize: 10.5, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
      {n > 9 ? '9+' : n}
    </span>
  ));

  return createPortal(
    <div className="no-print" style={{ position: 'fixed', right: 20, bottom: 20, zIndex: 1200, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 10, maxWidth: 'calc(100vw - 24px)' }}>
      {open && (
        <div role="dialog" aria-label={title}
          style={{ width: 340, maxWidth: '100%', height: 440, maxHeight: '70vh', display: 'flex', flexDirection: 'column', background: 'var(--surface)',
            border: '1px solid var(--border)', borderRadius: 14, boxShadow: 'var(--shadow-lg)', overflow: 'hidden' }}>
          <div style={{ background: 'var(--navy, #0f172a)', color: '#fff', padding: '12px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ fontWeight: 800, fontSize: 14 }}>{title}</div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close chat" style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer' }}><X size={17} /></button>
          </div>

          {channels.length > 1 && (
            <div role="tablist" style={{ display: 'flex', background: 'var(--surface)', borderBottom: '1px solid var(--border)' }}>
              {channels.map((c) => (
                <button key={c.key} type="button" role="tab" aria-selected={c.key === active} onClick={() => switchTo(c.key)}
                  style={{ flex: 1, padding: '9px 8px', border: 'none', cursor: 'pointer', background: 'transparent', fontSize: 12.5, fontWeight: 800, display: 'inline-flex', justifyContent: 'center', alignItems: 'center', gap: 6,
                    color: c.key === active ? '#2563eb' : 'var(--text-3)', borderBottom: c.key === active ? '2px solid #2563eb' : '2px solid transparent' }}>
                  {TAB_LABEL[c.key] || c.label} {unreadBadge(unreadOf(c), true)}
                </button>
              ))}
            </div>
          )}

          <div ref={listRef} style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 8, background: 'var(--surface-2)' }}>
            {messages.length === 0 && (
              <div style={{ margin: 'auto', textAlign: 'center', fontSize: 12.5, color: 'var(--text-3)', padding: 12 }}>
                {canSend ? 'No messages yet. Say hello to start the conversation.' : (current && current.open ? 'No messages in this thread yet.' : 'Chat opens once a volunteer is assigned to this request.')}
              </div>
            )}
            {messages.map((m) => (
              <div key={m.id} style={{ alignSelf: m.mine ? 'flex-end' : 'flex-start', maxWidth: '82%' }}>
                {!m.mine && <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-3)', margin: '0 4px 2px' }}>{m.sender_name} · {ROLE_LABEL[m.sender_role] || ''}</div>}
                <div style={{ padding: '8px 11px', borderRadius: 12, fontSize: 13.5, lineHeight: 1.45, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                  background: m.mine ? '#2563eb' : 'var(--surface)', color: m.mine ? '#fff' : 'var(--text)', border: m.mine ? 'none' : '1px solid var(--border)' }}>
                  {m.body}
                </div>
                <div style={{ fontSize: 10.5, color: 'var(--text-3)', margin: '2px 4px 0', textAlign: m.mine ? 'right' : 'left' }}>{timeOf(m.created_at)}</div>
              </div>
            ))}
          </div>

          {canSend ? (
            <form onSubmit={send} style={{ padding: 10, borderTop: '1px solid var(--border)', background: 'var(--surface)' }}>
              {error && <div role="alert" style={{ fontSize: 12, color: 'var(--red-text)', fontWeight: 700, marginBottom: 6 }}>{error}</div>}
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                <textarea className="input-field" rows={1} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey}
                  placeholder="Type a message…" aria-label="Message" style={{ flex: 1, resize: 'none', maxHeight: 90, boxSizing: 'border-box' }} />
                <button type="submit" disabled={!text.trim() || sending} aria-label="Send"
                  style={{ width: 40, height: 40, borderRadius: 10, border: 'none', background: '#2563eb', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: !text.trim() || sending ? 0.5 : 1 }}>
                  <Send size={17} />
                </button>
              </div>
            </form>
          ) : (
            <div style={{ padding: '10px 12px', borderTop: '1px solid var(--border)', fontSize: 12, color: 'var(--text-3)', display: 'flex', gap: 6, alignItems: 'center' }}>
              <Lock size={13} /> {current && current.open ? 'View only: the reporter and the volunteers write in this thread.' : (messages.length ? 'This chat is read-only now.' : 'Chat is not open yet.')}
            </div>
          )}
        </div>
      )}

      <button type="button" onClick={() => setOpen((o) => !o)} aria-label={open ? 'Close chat' : 'Open chat'}
        style={{ position: 'relative', width: 56, height: 56, borderRadius: 999, border: 'none', cursor: 'pointer', background: '#2563eb', color: '#fff',
          display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 22px rgba(37,99,235,0.45)' }}>
        {open ? <X size={24} /> : <MessageSquare size={24} />}
        {!open && totalUnread > 0 && (
          <span style={{ position: 'absolute', top: -2, right: -2, minWidth: 20, height: 20, padding: '0 5px', borderRadius: 999, background: '#dc2626', color: '#fff', fontSize: 11, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid var(--surface)' }}>
            {totalUnread > 9 ? '9+' : totalUnread}
          </span>
        )}
      </button>
    </div>,
    document.body
  );
}
