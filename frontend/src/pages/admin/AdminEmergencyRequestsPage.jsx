import React, { useCallback, useEffect, useState } from 'react';
import useAutoRefresh from '../../hooks/useAutoRefresh.js';
import usePersistedState from '../../hooks/usePersistedState.js';
import { Siren, AlertTriangle, FilterX, Search, Eye } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import AdminLayout from '../../components/admin/AdminLayout.jsx';
import { AdminStat, EmptyState, ErrorBlock, LoadingBlock, Segmented, StatusChip, SeverityChip, PaginationBar, num } from '../../components/admin/AdminParts.jsx';
import { fmtDateTime } from '../../components/RequestParts.jsx';

// Mirrors the EmergencyStatus choices on the backend (emergencies/models.py).
const STATUSES = [
  { value: '', label: 'All Statuses' },
  { value: 'REPORTED', label: 'Reported' },
  { value: 'VERIFIED', label: 'Verified' },
  { value: 'ACKNOWLEDGED', label: 'Acknowledged' },
  { value: 'ASSIGNED', label: 'Assigned' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'RESOLVED', label: 'Resolved' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

// Admin entry point: every emergency request, with a quick filter for the ones that actually
// need a decision right now (a volunteer has offered and is waiting to be confirmed or declined).
export default function AdminEmergencyRequestsPage() {
  const { navigateTo } = useAuth();
  // Remembered so Back from an offers page returns to the same filtered list
  const [status, setStatus] = usePersistedState('emergencies.status', '');
  const [needsAttention, setNeedsAttention] = usePersistedState('emergencies.needsAttention', false);
  const [search, setSearch] = usePersistedState('emergencies.q', '');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePersistedState('emergencies.pageSize', 10);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => { setPage(1); }, [status, needsAttention, search, pageSize]);

  // silent = background refresh: no spinner, and an error keeps the data already on screen
  const load = useCallback((silent = false) => {
    let stale = false;
    if (!silent) { setLoading(true); setError(''); }
    api.adminEmergencies({ status, needs_attention: needsAttention ? 'true' : '', q: search.trim(), page, page_size: pageSize })
      .then((res) => { if (!stale) setData(res); })
      .catch((e) => { if (!stale && !silent) setError(e.message || 'Could not load emergency requests.'); })
      .finally(() => { if (!stale && !silent) setLoading(false); });
    return () => { stale = true; };
  }, [status, needsAttention, search, page, pageSize]);
  useEffect(() => load(), [load]);
  useAutoRefresh(() => load(true), 30000);   // new reports and status changes appear on their own

  const attentionCount = data?.results?.filter((e) =>
    ['REPORTED', 'VERIFIED', 'ACKNOWLEDGED'].includes(e.status)).length ?? '…';

  return (
    <AdminLayout active="admin-emergencies" title="Emergency Management"
      subtitle="Every reported emergency, and the volunteer offers waiting on your decision.">
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', marginBottom: 18 }}>
        <AdminStat tone="blue" icon={<Siren size={17} />} label="Total Requests" value={data ? num(data.count) : '…'}
          hint="All-time emergency requests" />
        <AdminStat tone="orange" icon={<AlertTriangle size={17} />} label="Open Requests" value={loading || !data ? '…' : num(attentionCount)}
          hint="Not yet assigned to a volunteer" onClick={() => setStatus('')} />
      </div>

      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, boxShadow: 'var(--shadow-sm)' }}>
        <div style={{ padding: 16, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', borderBottom: '1px solid var(--border)' }}>
          <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: 360 }}>
            <Search size={15} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }} />
            <input
              className="input-field font-mono"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Emergency ID (EMG-...), title or place"
              style={{ paddingLeft: 34, fontSize: 13 }}
              aria-label="Search emergencies by ID"
            />
          </div>
          <Segmented label="Status" value={status} onChange={setStatus} options={STATUSES} />
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: 'var(--text-2)', cursor: 'pointer' }}>
            <input type="checkbox" checked={needsAttention} onChange={(e) => setNeedsAttention(e.target.checked)} />
            Needs my attention (has a pending volunteer offer)
          </label>
          {(status || needsAttention || search) && (
            <button type="button" className="btn-outline" onClick={() => { setStatus(''); setNeedsAttention(false); setSearch(''); }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', fontSize: 12.5 }}>
              <FilterX size={14} /> Clear Filters
            </button>
          )}
        </div>

        {error && <div style={{ padding: 16 }}><ErrorBlock message={error} onRetry={load} /></div>}
        {!error && !data && loading && <LoadingBlock />}
        {data && !error && (data.results.length === 0 ? (
          <EmptyState icon={Siren} text="No emergency requests match this filter." />
        ) : (
          <div style={{ overflowX: 'auto', opacity: loading ? 0.6 : 1, transition: 'opacity .15s' }}>
            <table className="table adm-compact" style={{ width: '100%', tableLayout: 'fixed' }}>
              <thead>
                <tr>
                  <th style={{ width: 170 }}>Emergency ID</th>
                  <th>Incident</th>
                  <th style={{ width: 96 }}>Priority</th>
                  <th style={{ width: 118 }}>Status</th>
                  <th style={{ width: 150 }}>Reported</th>
                  <th style={{ width: 64, textAlign: 'center' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((e) => (
                  <tr key={e.id}>
                    <td className="font-mono" style={{ fontSize: 11.5, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--royal-text)' }}>
                      {e.tracking_id}
                    </td>
                    <td style={{ overflow: 'hidden' }}>
                      <div title={e.title} style={{ fontWeight: 700, fontSize: 13, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {e.title}
                      </div>
                      <div title={e.address} style={{ fontSize: 11.5, color: 'var(--text-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: 2 }}>
                        {e.landmark || e.address || '—'}
                      </div>
                    </td>
                    <td><SeverityChip severity={e.severity} /></td>
                    <td><StatusChip status={e.status} /></td>
                    <td style={{ whiteSpace: 'nowrap', color: 'var(--text-2)', fontSize: 12 }}>{fmtDateTime(e.created_at)}</td>
                    <td style={{ textAlign: 'center' }}>
                      <button type="button" className="btn-outline" title="Review / Check Availability" aria-label="Review / Check Availability"
                        style={{ width: 34, height: 34, padding: 0, borderRadius: 8, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                        onClick={() => navigateTo('admin-emergency-offers', { id: e.id })}>
                        <Eye size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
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
            label="requests"
          />
        )}
      </div>
    </AdminLayout>
  );
}