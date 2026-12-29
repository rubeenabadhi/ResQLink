import React, { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useNotifications } from '../context/NotificationsContext.jsx';
import { fmtDateTime } from './RequestParts.jsx';

// Live notification bell + quick dropdown shared by Navbar (Citizen/Volunteer) and AdminLayout.
export default function NotificationBell() {
  const { user, navigateTo } = useAuth();
  const { unreadCount, version, markRead, markAllRead, openNotification } = useNotifications();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const boxRef = useRef(null);

  useEffect(() => {
    if (!open || !user) return;
    api.getNotifications({ page: 1, page_size: 5 })
      .then((res) => setItems(res?.results || []))
      .catch(() => {});
  }, [open, version, user]);

  useEffect(() => {
    if (!open) return undefined;
    const onClick = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  if (!user) return null;
  const pageKey = user.role === 'ADMIN' ? 'admin-notifications' : 'notifications';

  return (
    <div ref={boxRef} style={{ position: 'relative' }}>
      <button type="button" onClick={() => setOpen((o) => !o)} title="Notifications" aria-label="Notifications"
        style={{
          position: 'relative', width: 36, height: 36, borderRadius: 8, border: '1px solid var(--border)',
          background: 'var(--surface-2)', color: 'var(--text-2)', cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
        <Bell size={17} />
        {unreadCount > 0 && (
          <span style={{
            position: 'absolute', top: -5, right: -5, minWidth: 18, height: 18, padding: '0 4px',
            borderRadius: 999, background: '#dc2626', color: '#fff', fontSize: 10, fontWeight: 800,
            display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid var(--surface)',
          }}>
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div role="dialog" aria-label="Recent notifications" style={{
          position: 'absolute', top: 44, right: 0, width: 340, maxWidth: 'calc(100vw - 24px)',
          background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12,
          boxShadow: 'var(--shadow-lg)', zIndex: 1300, overflow: 'hidden',
        }}>
          <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontWeight: 800, fontSize: 13.5, color: 'var(--text)' }}>Notifications</span>
            {unreadCount > 0 && (
              <button type="button" onClick={markAllRead}
                style={{ background: 'none', border: 'none', color: 'var(--royal-text)', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <CheckCheck size={13} /> Mark all read
              </button>
            )}
          </div>

          <div style={{ maxHeight: 320, overflowY: 'auto' }}>
            {items.length === 0 ? (
              <div style={{ padding: 20, textAlign: 'center', fontSize: 13, color: 'var(--text-3)' }}>No notifications yet.</div>
            ) : items.map((n) => (
              <div key={n.id} style={{
                padding: '10px 14px', borderBottom: '1px solid var(--border)',
                background: n.is_read ? 'transparent' : 'var(--surface-2)',
              }}>
                <button type="button" onClick={() => { setOpen(false); openNotification(n); }}
                  style={{ width: '100%', textAlign: 'left', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
                  <div style={{ fontWeight: 700, fontSize: 12.5, color: 'var(--text)', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.title}</span>
                    {!n.is_read && <span style={{ width: 7, height: 7, borderRadius: 999, background: '#dc2626', flexShrink: 0, marginTop: 4 }} />}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 2, lineHeight: 1.35 }}>{n.message}</div>
                  <div style={{ fontSize: 10.5, color: 'var(--text-3)', marginTop: 4 }}>{fmtDateTime(n.created_at)}</div>
                </button>
                {!n.is_read && (
                  <button type="button" onClick={() => markRead(n.id)}
                    style={{ marginTop: 4, background: 'none', border: 'none', padding: 0, fontSize: 11, fontWeight: 700, color: 'var(--royal-text)', cursor: 'pointer' }}>
                    Mark as Read
                  </button>
                )}
              </div>
            ))}
          </div>

          <button type="button" onClick={() => { setOpen(false); navigateTo(pageKey); }}
            style={{ width: '100%', padding: '10px 14px', background: 'var(--surface-2)', border: 'none', borderTop: '1px solid var(--border)', color: 'var(--royal-text)', fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}>
            View All Notifications
          </button>
        </div>
      )}
    </div>
  );
}
