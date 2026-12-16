import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardList, Search, FilterX, Users, Clock, CheckCircle2, Hourglass, ChevronRight } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import useAutoRefresh from '../../hooks/useAutoRefresh.js';
import { withBack } from '../../utils/backTrail.js';
import usePersistedState from '../../hooks/usePersistedState.js';
import AdminLayout from '../../components/admin/AdminLayout.jsx';
import { AdminStat, EmptyState, ErrorBlock, LoadingBlock, Segmented, StatusChip, SeverityChip, num } from '../../components/admin/AdminParts.jsx';
import { fmtDateTime } from '../../components/RequestParts.jsx';

const FILTERS = [
  { value: 'LIVE', label: 'Live' },
  { value: 'ASSIGNED', label: 'Assigned' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'AWAITING_SIGNOFF', label: 'Awaiting Sign-off' },
  { value: 'COMPLETED', label: 'History' },
  { value: 'ALL', label: 'All' },
];

export default function AdminAssignmentsPage() {
  const { navigateTo } = useAuth();
  const [status, setStatus] = usePersistedState('assignments.status', 'LIVE');
  const [search, setSearch] = usePersistedState('assignments.q', '');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // silent = background refresh: no spinner, and an error keeps the data already on screen
  const load = useCallback((silent = false) => {
    let stale = false;
    if (!silent) { setLoading(true); setError(''); }
    api.adminAssignments({ status, q: search.trim() })
      .then((res) => { if (!stale) setData(res); })
      .catch((e) => { if (!stale && !silent) setError(e.message || 'Could not load assignments.'); })
      .finally(() => { if (!stale && !silent) setLoading(false); });
    return () => { stale = true; };
  }, [status, search]);
  useEffect(() => load(), [load]);
  useAutoRefresh(() => load(true), 8000);   // keep the list live without a reload

  const c = data?.counts || {};

  return (
    <AdminLayout active="admin-assignments" title="Assignment Management"
      subtitle="Manage confirmed response teams, active dispatches, and completed mission history.">
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', marginBottom: 18 }}>
        <AdminStat tone="blue" icon={<ClipboardList size={17} />} label="Live Assignments" value={data ? num(c.live) : '…'}
          hint="Currently assigned or in progress" onClick={() => setStatus('LIVE')} />
        <AdminStat tone="orange" icon={<Clock size={17} />} label="In Progress" value={data ? num(c.in_progress) : '…'}
          hint="Field team en route or on site" onClick={() => setStatus('IN_PROGRESS')} />
        <AdminStat tone="red" icon={<Hourglass size={17} />} label="Awaiting Sign-off" value={data ? num(c.awaiting_signoff) : '…'}
          hint="Marked completed by volunteer" onClick={() => setStatus('AWAITING_SIGNOFF')} />
        <AdminStat tone="green" icon={<CheckCircle2 size={17} />} label="Completed History" value={data ? num(c.completed) : '…'}
          hint="Resolved or cancelled missions" onClick={() => setStatus('COMPLETED')} />
      </div>

      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, boxShadow: 'var(--shadow-sm)' }}>
        <div style={{ padding: 16, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', borderBottom: '1px solid var(--border)' }}>
          <div style={{ position: 'relative', flex: '1 1 250px', maxWidth: 340 }}>
            <Search size={15} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }} />
            <input
              className="input-field font-mono"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by EMG / ASN ID, volunteer or place"
              style={{ paddingLeft: 34, fontSize: 13 }}
              aria-label="Search assignments"
            />
          </div>
          <Segmented label="Filter" value={status} onChange={setStatus} options={FILTERS} />
          {(status !== 'LIVE' || search) && (
            <button type="button" className="btn-outline" onClick={() => { setStatus('LIVE'); setSearch(''); }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', fontSize: 12.5 }}>
              <FilterX size={14} /> Reset
            </button>
          )}
        </div>

        {error && <div style={{ padding: 16 }}><ErrorBlock message={error} onRetry={load} /></div>}
        {!error && !data && loading && <LoadingBlock />}
        {data && !error && (data.results.length === 0 ? (
          <EmptyState icon={ClipboardList} text="No assignments match this filter." />
        ) : (
          <div style={{ overflowX: 'auto', opacity: loading ? 0.6 : 1, transition: 'opacity .15s' }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Assignment</th>
                  <th>Emergency ID</th>
                  <th>Incident</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Response Team</th>
                  <th>Updated</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((item) => {
                  const lead = item.team.find((m) => m.is_lead) || item.team[0];
                  const extra = Math.max(0, item.team.length - 1);
                  return (
                    <tr key={item.id}>
                      <td className="font-mono" style={{ fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', color: 'var(--teal-text)' }}>{item.assignment_id}</td>
                      <td className="font-mono" style={{ fontSize: 11.5, fontWeight: 700, whiteSpace: 'nowrap', color: 'var(--royal-text)' }}>{item.tracking_id}</td>
                      <td style={{ maxWidth: 230 }}>
                        <div style={{ fontWeight: 700, color: 'var(--text)' }}>{item.title}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.landmark || item.address}</div>
                      </td>
                      <td><SeverityChip severity={item.severity} /></td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                          <StatusChip status={item.status} />
                          {item.completion_requested_at && item.status === 'IN_PROGRESS' && (
                            <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--amber-text)' }}>Sign-off requested</span>
                          )}
                        </div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
                          <Users size={14} style={{ color: 'var(--text-3)' }} />
                          <span>{lead ? lead.name : '—'}{extra > 0 ? ` +${extra}` : ''}</span>
                        </div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap', color: 'var(--text-2)', fontSize: 12.5 }}>{fmtDateTime(item.updated_at)}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button type="button" className="btn-primary" style={{ padding: '6px 11px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                            onClick={() => navigateTo('admin-assignment-details', withBack('admin-assignments', {}, { id: item.id }))}>
                            Manage Team <ChevronRight size={13} />
                          </button>
                          <button type="button" className="btn-outline" style={{ padding: '6px 10px', fontSize: 12 }}
                            onClick={() => navigateTo('admin-emergency-offers', withBack('admin-assignments', {}, { id: item.id }))}>
                            Review
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </AdminLayout>
  );
}
