import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardList, Search, FilterX, Users, Clock, CheckCircle2, Hourglass, Eye } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import useAutoRefresh from '../../hooks/useAutoRefresh.js';
import { withBack } from '../../utils/backTrail.js';
import usePersistedState from '../../hooks/usePersistedState.js';
import AdminLayout from '../../components/admin/AdminLayout.jsx';
import { AdminStat, EmptyState, ErrorBlock, LoadingBlock, Segmented, StatusChip, SeverityChip, PaginationBar, num } from '../../components/admin/AdminParts.jsx';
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
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePersistedState('assignments.pageSize', 10);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Reset to page 1 when filters change
  useEffect(() => { setPage(1); }, [status, search, pageSize]);

  // silent = background refresh: no spinner, and an error keeps the data already on screen
  const load = useCallback((silent = false) => {
    let stale = false;
    if (!silent) { setLoading(true); setError(''); }
    api.adminAssignments({ status, q: search.trim(), page, page_size: pageSize })
      .then((res) => { if (!stale) setData(res); })
      .catch((e) => { if (!stale && !silent) setError(e.message || 'Could not load assignments.'); })
      .finally(() => { if (!stale && !silent) setLoading(false); });
    return () => { stale = true; };
  }, [status, search, page, pageSize]);
  useEffect(() => load(), [load]);
  useAutoRefresh(() => load(true), 30000);   // keep the list live without a reload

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
            <table className="table adm-compact" style={{ width: '100%', tableLayout: 'fixed' }}>
              <thead>
                <tr>
                  <th style={{ width: 175 }}>ID</th>
                  <th>Incident</th>
                  <th style={{ width: 92 }}>Priority</th>
                  <th style={{ width: 108 }}>Status</th>
                  <th style={{ width: 145 }}>Team</th>
                  <th style={{ width: 145 }}>Updated</th>
                  <th style={{ width: 64, textAlign: 'center' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((item) => {
                  const lead = item.team.find((m) => m.is_lead) || item.team[0];
                  const extra = Math.max(0, item.team.length - 1);
                  return (
                    <tr key={item.id}>
                      <td className="font-mono" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--teal-text)' }}>{item.assignment_id}</div>
                        <div style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--royal-text)', marginTop: 2 }}>{item.tracking_id}</div>
                      </td>
                      <td style={{ overflow: 'hidden' }}>
                        <div title={item.title} style={{ fontWeight: 700, fontSize: 13, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.title}</div>
                        <div title={item.landmark || item.address} style={{ fontSize: 11.5, color: 'var(--text-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: 2 }}>{item.landmark || item.address}</div>
                      </td>
                      <td><SeverityChip severity={item.severity} /></td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'flex-start' }}>
                          <StatusChip status={item.status} />
                          {item.completion_requested_at && item.status === 'IN_PROGRESS' && (
                            <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--amber-text)' }}>Sign-off req.</span>
                          )}
                        </div>
                      </td>
                      <td style={{ overflow: 'hidden' }}>
                        <div title={lead ? lead.name : '—'} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 700, color: 'var(--text)', overflow: 'hidden' }}>
                          <Users size={13} style={{ color: 'var(--text-3)', flexShrink: 0 }} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{lead ? lead.name : '—'}{extra > 0 ? ` +${extra}` : ''}</span>
                        </div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap', color: 'var(--text-2)', fontSize: 12 }}>{fmtDateTime(item.updated_at)}</td>
                      <td style={{ textAlign: 'center' }}>
                        <button type="button" className="btn-outline" title="Review" aria-label="Review"
                          style={{ width: 34, height: 34, padding: 0, borderRadius: 8, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                          onClick={() => navigateTo('admin-emergency-offers', withBack('admin-assignments', {}, { id: item.id }))}>
                          <Eye size={16} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
        {data && !error && (
          <PaginationBar
            page={data.page || page}
            pages={data.pages || 1}
            count={data.count || 0}
            pageSize={pageSize}
            onPage={setPage}
            onPageSize={setPageSize}
            label="assignments"
          />
        )}
      </div>
    </AdminLayout>
  );
}
