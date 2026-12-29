import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell, Search, CheckCheck, Siren, HeartHandshake, ShieldCheck, CheckCircle2,
  XCircle, MessageSquare, Video, Phone, Clock, UserCheck,
} from 'lucide-react';
import { api } from '../api/client.js';
import { useNotifications } from '../context/NotificationsContext.jsx';
import { EmptyState, ErrorBlock, LoadingBlock, PaginationBar, SeverityChip } from './admin/AdminParts.jsx';
import { fmtDateTime } from './RequestParts.jsx';

const EVENT_STYLE = {
  EMERGENCY_REPORTED:  { Icon: Siren,          bg: 'var(--red-soft)',    fg: 'var(--red-text)' },
  VOLUNTEER_OFFER:     { Icon: HeartHandshake, bg: 'var(--teal-soft)',   fg: 'var(--teal-text)' },
  EMERGENCY_VERIFIED:  { Icon: ShieldCheck,    bg: 'var(--violet-soft)', fg: 'var(--violet-text)' },
  VOLUNTEER_ASSIGNED:  { Icon: UserCheck,      bg: 'var(--royal-soft)',  fg: 'var(--royal-text)' },
  VOLUNTEER_DECLINED:  { Icon: XCircle,        bg: 'var(--surface-3)',   fg: 'var(--text-3)' },
  STATUS_UPDATE:       { Icon: Clock,          bg: 'var(--amber-soft)',  fg: 'var(--amber-text)' },
  EMERGENCY_CANCELLED: { Icon: XCircle,        bg: 'var(--red-soft)',    fg: 'var(--red-text)' },
  EMERGENCY_RESOLVED:  { Icon: CheckCircle2,   bg: 'var(--green-soft)',  fg: 'var(--green-text)' },
  CHAT_MESSAGE:        { Icon: MessageSquare,  bg: 'var(--royal-soft)',  fg: 'var(--royal-text)' },
  CALL_VIDEO:          { Icon: Video,          bg: 'var(--green-soft)',  fg: 'var(--green-text)' },
  CALL_AUDIO:          { Icon: Phone,          bg: 'var(--green-soft)',  fg: 'var(--green-text)' },
};

// Reusable live notification list (Figma-style cards) used by Admin, Volunteer, and Citizen pages.
export default function NotificationFeed() {
  const { version, markRead, markAllRead, openNotification } = useNotifications();
  const [search, setSearch] = useState('');
  const [eventType, setEventType] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => { setPage(1); }, [search, eventType, status, pageSize]);

  const load = useCallback((silent = false) => {
    let stale = false;
    if (!silent) { setLoading(true); setError(''); }
    api.getNotifications({ q: search.trim(), event_type: eventType, status, page, page_size: pageSize })
      .then((res) => { if (!stale) setData(res); })
      .catch((e) => { if (!stale && !silent) setError(e.message || 'Could not load notifications.'); })
      .finally(() => { if (!stale && !silent) setLoading(false); });
    return () => { stale = true; };
  }, [search, eventType, status, page, pageSize]);

  // Reload whenever filters change OR a live WebSocket notification arrives (version bump)
  useEffect(() => load(false), [load]);
  useEffect(() => { if (version > 0) load(true); }, [version]); // eslint-disable-line react-hooks/exhaustive-deps

  const eventTypes = data?.event_types || [];

  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, boxShadow: 'var(--shadow-sm)' }}>
      {/* Filter bar */}
      <div style={{ padding: 14, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', borderBottom: '1px solid var(--border)' }}>
        <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 380 }}>
          <Search size={15} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }} />
          <input className="input-field" value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Search received alerts, incidents..." style={{ paddingLeft: 34, fontSize: 13 }} aria-label="Search notifications" />
        </div>
        <select className="input-field" value={eventType} onChange={(e) => setEventType(e.target.value)}
          aria-label="Filter by event type" style={{ width: 'auto', minWidth: 160, fontSize: 13 }}>
          <option value="">All Event Types</option>
          {eventTypes.map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}
        </select>
        <select className="input-field" value={status} onChange={(e) => setStatus(e.target.value)}
          aria-label="Filter by read status" style={{ width: 'auto', minWidth: 130, fontSize: 13 }}>
          <option value="">All Statuses</option>
          <option value="unread">Unread</option>
          <option value="read">Read</option>
        </select>
        {data && data.unread_count > 0 && (
          <button type="button" className="btn-outline" onClick={markAllRead}
            style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px', fontSize: 12.5 }}>
            <CheckCheck size={15} /> Mark All Read ({data.unread_count})
          </button>
        )}
      </div>

      {error && <div style={{ padding: 16 }}><ErrorBlock message={error} onRetry={() => load(false)} /></div>}
      {!error && loading && !data && <LoadingBlock />}
      {!error && data && data.results.length === 0 && (
        <EmptyState icon={Bell} text="No notifications match this filter." />
      )}

      {!error && data && data.results.length > 0 && (
        <div style={{ display: 'grid', opacity: loading ? 0.65 : 1, transition: 'opacity .15s' }}>
          {data.results.map((n, idx) => {
            const st = EVENT_STYLE[n.event_type] || { Icon: Bell, bg: 'var(--royal-soft)', fg: 'var(--royal-text)' };
            const Icon = st.Icon;
            const isCall = n.event_type === 'CALL_VIDEO' || n.event_type === 'CALL_AUDIO';
            return (
              <div key={n.id} style={{
                display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap',
                padding: '15px 18px',
                background: n.is_read ? 'transparent' : 'var(--surface-2)',
                borderTop: idx > 0 ? '1px solid var(--border)' : 'none',
              }}>
                <div style={{ width: 40, height: 40, borderRadius: 10, background: st.bg, color: st.fg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Icon size={19} />
                </div>

                <div style={{ flex: '1 1 280px', minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 800, fontSize: 14, color: 'var(--text)' }}>{n.title}</span>
                    {n.priority && <SeverityChip severity={n.priority} />}
                    {!n.is_read && (
                      <span style={{ fontSize: 10, fontWeight: 800, padding: '2px 8px', borderRadius: 999, background: 'var(--red-soft)', color: 'var(--red-text)', border: '1px solid var(--border-red)', letterSpacing: '0.03em' }}>
                        Unread
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 4, lineHeight: 1.45 }}>{n.message}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 5, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><Clock size={11} /> {fmtDateTime(n.created_at)}</span>
                    {n.tracking_id && <span className="font-mono">· Ref #{n.tracking_id}</span>}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexShrink: 0 }}>
                  {!n.is_read && (
                    <button type="button" className="btn-outline" onClick={() => markRead(n.id)}
                      style={{ padding: '7px 12px', fontSize: 12, borderRadius: 8, whiteSpace: 'nowrap' }}>
                      Mark as Read
                    </button>
                  )}
                  <button type="button" className={isCall ? 'btn-success' : 'btn-dark'} onClick={() => openNotification(n)}
                    style={{ padding: '7px 13px', fontSize: 12, borderRadius: 8, whiteSpace: 'nowrap' }}>
                    {isCall ? 'Join Call' : 'View Details'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {data && !error && (
        <PaginationBar
          page={data.page || page}
          pages={data.pages || 1}
          count={data.count || 0}
          pageSize={pageSize}
          sizes={[10, 15, 30]}
          onPage={setPage}
          onPageSize={setPageSize}
          label="notifications"
        />
      )}
    </div>
  );
}
