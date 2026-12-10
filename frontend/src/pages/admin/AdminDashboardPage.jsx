import React, { useCallback, useEffect, useState } from 'react';
import {
  Users, Siren, AlertTriangle, HeartHandshake, Building2, HandCoins, UserCheck, FileText, ShieldCheck, BadgeCheck, CircleCheck, UserPlus, Clock3,
} from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import AdminLayout from '../../components/admin/AdminLayout.jsx';
import {
  AdminCard, AdminStat, Donut, EmptyState, ErrorBlock, LoadingBlock, Segmented, SeverityChip, StatusChip, TrendChart,
  num, severityEdge, timeAgo,
} from '../../components/admin/AdminParts.jsx';

const RANGES = [{ value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }];
const PER = { daily: 'day', weekly: 'week', monthly: 'month' };

// Sum the counts of several statuses (the strip groups the 7 statuses into 4 stages)
const sumStatus = (rows, keys) => rows.filter((r) => keys.includes(r.status)).reduce((s, r) => s + r.count, 0);

// Sentence for one entry of "Recent Activities"
function describe(a) {
  if (a.type === 'volunteer') {
    return { icon: UserPlus, tone: 'var(--teal)', title: a.verified ? 'Volunteer Registered & Approved' : 'New Volunteer Registration', sub: a.name };
  }
  const by = a.by ? ` by ${a.by}` : '';
  const map = {
    REPORTED: [FileText, 'var(--royal)', 'New Emergency Request', `Submitted by ${a.reporter_name}`],
    VERIFIED: [BadgeCheck, 'var(--royal)', 'Emergency Request Verified', `Verified${by}`],
    ACKNOWLEDGED: [BadgeCheck, 'var(--royal)', 'Request Acknowledged', `Acknowledged${by}`],
    ASSIGNED: [UserCheck, 'var(--teal)', 'Volunteer Assigned', `Assigned${by}`],
    IN_PROGRESS: [Siren, 'var(--amber)', 'Rescue In Progress', `Updated${by}`],
    RESOLVED: [CircleCheck, 'var(--green)', 'Emergency Resolved', `Resolved${by}`],
    CANCELLED: [AlertTriangle, 'var(--text-3)', 'Request Cancelled', `Cancelled${by}`],
  };
  const [icon, tone, title, sub] = map[a.status] || [Siren, 'var(--royal)', 'Status Updated', a.status];
  return { icon, tone, title, sub: `${sub} · ${a.tracking_id}` };
}

export default function AdminDashboardPage() {
  const { user, navigateTo } = useAuth();
  const [range, setRange] = useState('daily');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);   // true while a new chart range loads (the old numbers stay visible)

  const load = useCallback(() => {
    setError('');
    setBusy(true);
    api.adminDashboard(range).then(setData).catch((e) => setError(e.message || 'Could not load the dashboard.')).finally(() => setBusy(false));
  }, [range]);
  useEffect(() => { load(); }, [load]);

  const u = data?.users; const e = data?.emergencies;
  const stages = data && [
    { label: 'Pending Verification', value: sumStatus(data.by_status, ['REPORTED']), color: 'var(--amber)', soft: 'var(--amber-soft)' },
    { label: 'Awaiting Assignment', value: sumStatus(data.by_status, ['VERIFIED', 'ACKNOWLEDGED']), color: 'var(--royal)', soft: 'var(--royal-soft)' },
    { label: 'Active Rescue', value: sumStatus(data.by_status, ['ASSIGNED', 'IN_PROGRESS']), color: 'var(--red)', soft: 'var(--red-soft)' },
    { label: 'Completed / Resolved', value: sumStatus(data.by_status, ['RESOLVED']), color: 'var(--green)', soft: 'var(--green-soft)' },
  ];
  const received = data ? data.trend.reduce((s, d) => s + d.received, 0) : 0;
  const resolved = data ? data.trend.reduce((s, d) => s + d.resolved, 0) : 0;
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <AdminLayout active="admin-dashboard" title="Dashboard"
      subtitle={`Welcome back, ${user?.first_name || user?.username || 'Admin'} · ${today}`}>
      {error && <ErrorBlock message={error} onRetry={load} />}
      {!error && !data && <LoadingBlock />}
      {data && (
        <div style={{ display: 'grid', gap: 18 }}>
          {/* Headline numbers. Facilities and Donations are greyed out until those features exist. */}
          <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
            <AdminStat tone="blue" icon={<Users size={17} />} label="Total Users" value={num(u.total)} hint={`${num(u.citizens)} citizens · ${num(u.volunteers)} volunteers`} />
            <AdminStat tone="orange" icon={<FileText size={17} />} label="Emergency Requests" value={num(e.total)} hint={`${e.today} received today`} />
            <AdminStat tone="red" icon={<AlertTriangle size={17} />} label="Active Emergencies" value={num(e.active)} hint={`${e.critical_active} critical`} />
            <AdminStat tone="green" icon={<HeartHandshake size={17} />} label="Available Volunteers" value={num(u.available_volunteers)} hint={`of ${num(u.verified_volunteers)} approved`} />
            <AdminStat soon icon={<Building2 size={17} />} label="Available Facilities" />
            <AdminStat soon icon={<HandCoins size={17} />} label="Total Donations" />
          </div>

          {u.pending_volunteers > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', background: 'var(--amber-soft)', border: '1px solid var(--border-amber)', borderRadius: 12, padding: '12px 16px' }}>
              <UserCheck size={18} style={{ color: 'var(--amber-text)' }} />
              <span style={{ flex: 1, fontSize: 14, fontWeight: 700, color: 'var(--amber-text)' }}>
                {u.pending_volunteers} volunteer{u.pending_volunteers === 1 ? ' is' : 's are'} waiting for your approval
              </span>
              <button type="button" className="btn-outline" onClick={() => navigateTo('admin-users', { status: 'pending' })}>Review now</button>
            </div>
          )}

          {/* The 7 request statuses grouped into 4 stages */}
          <AdminCard style={{ padding: '14px 18px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
              <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: '.06em', color: 'var(--text-3)', textTransform: 'uppercase', flex: '0 0 130px' }}>Emergency operations status</div>
              <div style={{ flex: '1 1 300px', display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
                {stages.map((s) => (
                  <div key={s.label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '8px 14px', borderRadius: 10, background: s.soft, border: `1px solid ${s.color}` }}>
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text)' }}>{s.label}</span>
                    <span style={{ fontSize: 20, fontWeight: 800, color: s.color }}>{num(s.value)}</span>
                  </div>
                ))}
              </div>
            </div>
          </AdminCard>

          <div className="adm-two">
            <AdminCard title="Emergency Requests Trend" hint="Requests received vs requests successfully resolved"
              action={<Segmented label="Chart range" options={RANGES} value={range} onChange={setRange} />}>
              <div style={{ opacity: busy ? 0.55 : 1, transition: 'opacity .15s' }}><TrendChart data={data.trend} range={data.range} /></div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 10 }}>
                <span style={{ fontSize: 12, padding: '5px 10px', borderRadius: 8, background: 'var(--royal-soft)', color: 'var(--royal-text)', fontWeight: 700 }}>
                  ● Received: {num(received)} (avg {(received / data.trend.length).toFixed(1)}/{PER[data.range]})
                </span>
                <span style={{ fontSize: 12, padding: '5px 10px', borderRadius: 8, background: 'var(--teal-soft)', color: 'var(--teal-text)', fontWeight: 700 }}>
                  ● Resolved: {num(resolved)}{e.resolution_rate !== null && ` · ${e.resolution_rate}% overall resolution rate`}
                </span>
              </div>
            </AdminCard>
            <AdminCard title="Emergency Categories" hint="Distribution across reported incident types"
              action={<span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-2)', border: '1px solid var(--border)', borderRadius: 999, padding: '3px 10px' }}>{num(e.total)} total</span>}>
              <Donut items={data.by_category} />
            </AdminCard>
          </div>

          <div className="adm-two">
            <AdminCard title="Recent Emergency Requests" hint="Latest inbound reports requiring coordination">
              {data.recent_emergencies.length === 0 ? <EmptyState text="No emergency has been reported yet." icon={Siren} /> : (
                <div style={{ overflowX: 'auto' }}>
                  <table className="table adm-compact">
                    <thead><tr><th>Request ID</th><th>Citizen</th><th>Type</th><th>Location</th><th>Priority</th><th>Status</th></tr></thead>
                    <tbody>
                      {data.recent_emergencies.map((r) => (
                        <tr key={r.id}>
                          <td className="font-mono" style={{ fontSize: 11, whiteSpace: 'nowrap', boxShadow: `inset 4px 0 0 ${severityEdge(r.severity)}` }}>{r.tracking_id}</td>
                          <td><div style={{ fontWeight: 700 }}>{r.reporter_name}</div><div style={{ fontSize: 11.5, color: 'var(--text-3)' }}>{r.reporter_type === 'GUEST' ? 'Guest' : 'Citizen'}</div></td>
                          <td style={{ maxWidth: 96, fontSize: 13 }}>{r.emergency_type_display}</td>
                          <td style={{ maxWidth: 110, color: 'var(--text-2)', fontSize: 13 }}><div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.address}>{r.address}</div></td>
                          <td><SeverityChip severity={r.severity} /></td>
                          <td><StatusChip status={r.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </AdminCard>

            <AdminCard title="Recent Activities" hint="Latest events on the platform">
              {data.activities.length === 0 ? <EmptyState text="Nothing has happened yet." icon={Clock3} /> : (
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 14 }}>
                  {data.activities.map((a, i) => {
                    const d = describe(a); const Icon = d.icon;
                    return (
                      <li key={i} style={{ display: 'flex', gap: 12 }}>
                        <span style={{ width: 30, height: 30, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--surface-3)', color: d.tone }}><Icon size={15} /></span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                            <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }}>{d.title}</span>
                            <span style={{ fontSize: 11, color: 'var(--text-3)', whiteSpace: 'nowrap' }}>{timeAgo(a.at)}</span>
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.sub}</div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </AdminCard>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}