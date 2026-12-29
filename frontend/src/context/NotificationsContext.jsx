import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, X, Video, Phone } from 'lucide-react';
import { api } from '../api/client.js';
import { useAuth } from './AuthContext.jsx';
import useUserNotificationSocket from '../hooks/useUserNotificationSocket.js';

const NotificationsContext = createContext(null);

export function useNotifications() {
  return useContext(NotificationsContext);
}

// Single app-wide provider that keeps the unread count in sync, pushes live toast alerts when
// a notification arrives over /ws/notifications/, and routes "View Details" to the right page
// for Admin, Volunteer, and Citizen.
export function NotificationsProvider({ children }) {
  const { user, navigateTo, homeFor } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);
  const [version, setVersion] = useState(0);       // bumped on every live push or mark-read
  const [liveToast, setLiveToast] = useState(null);

  const loggedIn = !!user;

  const refreshUnread = useCallback(() => {
    if (!loggedIn) { setUnreadCount(0); return; }
    api.getNotificationUnreadCount()
      .then((res) => setUnreadCount(res?.unread_count || 0))
      .catch(() => {});
  }, [loggedIn]);

  useEffect(() => { refreshUnread(); }, [refreshUnread]);

  useEffect(() => {
    if (!liveToast) return undefined;
    const t = setTimeout(() => setLiveToast(null), 6500);
    return () => clearTimeout(t);
  }, [liveToast]);

  useUserNotificationSocket((msg) => {
    if (!msg || msg.kind !== 'notification' || !msg.data) return;
    setUnreadCount((c) => c + 1);
    setVersion((v) => v + 1);
    setLiveToast(msg.data);
  }, loggedIn);

  const markRead = useCallback(async (id) => {
    try {
      const res = await api.markNotificationRead(id);
      setUnreadCount(typeof res?.unread_count === 'number' ? res.unread_count : (c) => Math.max(0, c - 1));
      setVersion((v) => v + 1);
    } catch { /* ignore */ }
  }, []);

  const markAllRead = useCallback(async () => {
    try {
      await api.markAllNotificationsRead();
      setUnreadCount(0);
      setVersion((v) => v + 1);
    } catch { /* ignore */ }
  }, []);

  const openNotification = useCallback((n) => {
    if (!n) return;
    if (!n.is_read) markRead(n.id);
    setLiveToast(null);
    const isCall = n.event_type === 'CALL_VIDEO' || n.event_type === 'CALL_AUDIO';
    if (isCall && n.emergency_id) {
      navigateTo('call', {
        id: n.emergency_id,
        mode: n.meta?.call_mode || (n.event_type === 'CALL_AUDIO' ? 'audio' : 'video'),
        back: homeFor(user?.role),
      });
      return;
    }
    if (n.emergency_id) {
      if (user?.role === 'ADMIN') {
        navigateTo('admin-emergency-offers', { id: n.emergency_id, from: 'admin-notifications' });
      } else if (user?.role === 'VOLUNTEER') {
        navigateTo('volunteer-available-details', { id: n.emergency_id });
      } else {
        navigateTo('request-details', { id: n.emergency_id });
      }
      return;
    }
    navigateTo(user?.role === 'ADMIN' ? 'admin-notifications' : 'notifications');
  }, [markRead, navigateTo, user?.role, homeFor]);

  const toastIsCall = liveToast && (liveToast.event_type === 'CALL_VIDEO' || liveToast.event_type === 'CALL_AUDIO');

  return (
    <NotificationsContext.Provider value={{ unreadCount, version, refreshUnread, markRead, markAllRead, openNotification }}>
      {children}
      {liveToast && createPortal(
        <div role="status" style={{
          position: 'fixed', bottom: 20, left: 20, zIndex: 1400, width: 350, maxWidth: 'calc(100vw - 32px)',
          background: 'var(--surface)', border: '1px solid var(--border-primary)', borderLeft: '4px solid var(--royal)',
          borderRadius: 12, padding: '12px 14px', boxShadow: 'var(--shadow-lg)', display: 'flex', gap: 10, alignItems: 'flex-start',
        }}>
          <div style={{ width: 34, height: 34, borderRadius: 9, background: toastIsCall ? 'var(--green-soft)' : 'var(--royal-soft)', color: toastIsCall ? 'var(--green-text)' : 'var(--royal-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            {liveToast.event_type === 'CALL_VIDEO' ? <Video size={17} /> : liveToast.event_type === 'CALL_AUDIO' ? <Phone size={17} /> : <Bell size={17} />}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 800, fontSize: 13.5, color: 'var(--text)' }}>{liveToast.title}</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-2)', marginTop: 2, lineHeight: 1.4 }}>{liveToast.message}</div>
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button type="button" className="btn-primary" onClick={() => openNotification(liveToast)}
                style={{ padding: '4px 10px', fontSize: 11.5, borderRadius: 7 }}>
                {toastIsCall ? 'Join Call' : 'View Details'}
              </button>
              <button type="button" className="btn-outline" onClick={() => { markRead(liveToast.id); setLiveToast(null); }}
                style={{ padding: '4px 10px', fontSize: 11.5, borderRadius: 7 }}>
                Mark Read
              </button>
            </div>
          </div>
          <button type="button" onClick={() => setLiveToast(null)} aria-label="Dismiss"
            style={{ background: 'none', border: 'none', color: 'var(--text-3)', cursor: 'pointer', padding: 0 }}>
            <X size={15} />
          </button>
        </div>,
        document.body,
      )}
    </NotificationsContext.Provider>
  );
}
