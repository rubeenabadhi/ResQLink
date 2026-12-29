import React from 'react';
import AdminLayout from '../../components/admin/AdminLayout.jsx';
import NotificationFeed from '../../components/NotificationFeed.jsx';

export default function AdminNotificationsPage() {
  return (
    <AdminLayout
      active="admin-notifications"
      title="Notifications"
      subtitle="Live emergency alerts, volunteer offers, status updates, messages, and call requests."
    >
      <NotificationFeed />
    </AdminLayout>
  );
}
