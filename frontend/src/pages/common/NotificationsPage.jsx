import React from 'react';
import { Bell } from 'lucide-react';
import NotificationFeed from '../../components/NotificationFeed.jsx';
import { PAGE_MAX } from '../../components/RequestParts.jsx';

// Shared Notifications page for Citizens and Volunteers.
export default function NotificationsPage() {
  return (
    <div className="animate-fade-in" style={{ background: 'var(--bg)', minHeight: '70vh', padding: '28px 20px 60px' }}>
      <div style={{ maxWidth: PAGE_MAX, margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
          <Bell size={22} style={{ color: 'var(--royal-text)' }} />
          <h1 style={{ fontSize: 26, fontWeight: 800, color: 'var(--text)', margin: 0 }}>Notifications</h1>
        </div>
        <p style={{ color: 'var(--text-2)', fontSize: 14, margin: '0 0 18px' }}>
          Live alerts for emergencies, assignments, status updates, messages, and incoming calls.
        </p>
        <NotificationFeed />
      </div>
    </div>
  );
}
