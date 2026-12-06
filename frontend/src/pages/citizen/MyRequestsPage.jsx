import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import StatCard from '../../components/StatCard';
import {
  MapPin, Users, Clock, Plus, Loader2, Inbox, Search, Phone, X, FileText,
  ListChecks, Activity, CheckCircle2, Hourglass, ChevronLeft, ChevronRight
} from 'lucide-react';

// ── Status groups ────────────────────────────────────────────────────────────
const PENDING = ['REPORTED'];                                         // waiting for a coordinator
const ACTIVE = ['VERIFIED', 'ACKNOWLEDGED', 'ASSIGNED', 'IN_PROGRESS']; // being handled
const RESOLVED = ['RESOLVED'];
const SEVERITY_RANK = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };

// Colour of the status chip
const STATUS_STYLE = {
  RESOLVED: { bg: 'var(--green-soft)', color: 'var(--green-text)', border: 'var(--border-green)' },
  CANCELLED: { bg: 'var(--surface-3)', color: 'var(--text-3)', border: 'var(--border)' },
  IN_PROGRESS: { bg: 'var(--royal-soft)', color: 'var(--royal-text)', border: 'var(--border-primary)' },
  ASSIGNED: { bg: 'var(--royal-soft)', color: 'var(--royal-text)', border: 'var(--border-primary)' },
  VERIFIED: { bg: 'var(--royal-soft)', color: 'var(--royal-text)', border: 'var(--border-primary)' },
  ACKNOWLEDGED: { bg: 'var(--royal-soft)', color: 'var(--royal-text)', border: 'var(--border-primary)' },
  DEFAULT: { bg: 'var(--amber-soft)', color: 'var(--amber-text)', border: 'var(--border-amber)' },
};
// Red is used only for the serious severity levels
const SEVERITY_STYLE = {
  CRITICAL: { bg: 'var(--red-soft)', color: 'var(--red-text)', border: 'var(--border-critical)' },
  HIGH: { bg: 'var(--red-soft)', color: 'var(--red-text)', border: 'var(--border-red)' },
  MEDIUM: { bg: 'var(--amber-soft)', color: 'var(--amber-text)', border: 'var(--border-amber)' },
  LOW: { bg: 'var(--teal-soft)', color: 'var(--teal-text)', border: 'var(--border-teal)' },
};
const chip = (s) => ({
  background: s.bg, color: s.color, border: `1px solid ${s.border}`, display: 'inline-block',
  fontSize: 10, fontWeight: 700, padding: '3px 9px', borderRadius: 999, letterSpacing: '0.04em', textTransform: 'uppercase', whiteSpace: 'nowrap'
});

const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtTime = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

// Detail popup with the full report and its status timeline (loaded from the backend)
function DetailModal({ id, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.getCitizenEmergencyDetail(id).then(setData).catch(() => setError('Could not load this request.'));
  }, [id]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const row = (label, value) => value ? (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</div>
      <div style={{ fontSize: 14, color: 'var(--text)', fontWeight: 600, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{value}</div>
    </div>
  ) : null;

  return (
    <div role="dialog" aria-modal="true" aria-label="Request details" onClick={onClose}
      style={{ position: 'fixed', inset: 0, background: 'var(--overlay, rgba(15,23,42,0.55))', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, overflowY: 'auto' }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: 'var(--surface)', borderRadius: 16, padding: '26px 28px', maxWidth: 560, width: '100%', boxShadow: 'var(--shadow-lg)', position: 'relative', maxHeight: '90vh', overflowY: 'auto' }}>
        <button onClick={onClose} aria-label="Close" style={{ position: 'absolute', right: 16, top: 16, background: 'none', border: 'none', color: 'var(--text-3)', cursor: 'pointer' }}><X size={18} /></button>
        {error && <div style={{ color: 'var(--red-text)' }}>{error}</div>}
        {!data && !error && <div style={{ textAlign: 'center', padding: 30 }}><Loader2 className="spin" size={24} /></div>}
        {data && (
          <>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--text-3)' }}>{data.tracking_id}</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--text)', margin: '2px 0 10px' }}>{data.title}</div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
              <span style={chip(SEVERITY_STYLE[data.severity] || SEVERITY_STYLE.LOW)}>{data.severity_display}</span>
              <span style={chip(STATUS_STYLE[data.status] || STATUS_STYLE.DEFAULT)}>{data.status_display}</span>
            </div>
            {row('Category', data.emergency_type_display)}
            {row('Situation', data.description)}
            {row('Location', [data.address, data.landmark].filter(Boolean).join(' · '))}
            {row('People affected', String(data.affected_people_count || 1))}
            {row('Submitted', `${fmtDate(data.created_at)}, ${fmtTime(data.created_at)}`)}
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em', margin: '18px 0 8px' }}>Status timeline</div>
            {(data.status_history || []).length === 0 && <div style={{ fontSize: 13, color: 'var(--text-3)' }}>No updates yet. A coordinator will review your request.</div>}
            {(data.status_history || []).map((h) => (
              <div key={h.id} style={{ display: 'flex', gap: 10, marginBottom: 10 }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: 'var(--teal)', marginTop: 5, flexShrink: 0 }} />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>{h.status.replace('_', ' ')}</div>
                  {h.notes && <div style={{ fontSize: 12, color: 'var(--text-2)' }}>{h.notes}</div>}
                  <div style={{ fontSize: 11, color: 'var(--text-3)' }}>{fmtDate(h.created_at)}, {fmtTime(h.created_at)}</div>
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

export default function MyRequestsPage() {
  const { navigateTo } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');   // ALL | PENDING | ACTIVE | RESOLVED | CANCELLED
  const [category, setCategory] = useState('ALL');
  const [sort, setSort] = useState('NEWEST');                // NEWEST | OLDEST | SEVERITY
  const [pageSize, setPageSize] = useState(5);
  const [page, setPage] = useState(1);
  const [detailId, setDetailId] = useState(null);

  // Load this citizen's own requests from the backend
  useEffect(() => {
    api.getCitizenHistory()
      .then((data) => setItems(Array.isArray(data) ? data : data?.results || []))
      .catch(() => setError('Could not load your requests. Please refresh and try again.'))
      .finally(() => setLoading(false));
  }, []);

  const counts = useMemo(() => ({
    total: items.length,
    active: items.filter((e) => ACTIVE.includes(e.status)).length,
    resolved: items.filter((e) => RESOLVED.includes(e.status)).length,
    pending: items.filter((e) => PENDING.includes(e.status)).length,
  }), [items]);

  const categories = useMemo(() => {
    const map = new Map();
    items.forEach((e) => map.set(e.emergency_type, e.emergency_type_display || e.emergency_type));
    return [...map.entries()];
  }, [items]);

  // Search + filters + sorting, all done in the browser on the loaded list
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((e) => {
      if (statusFilter === 'PENDING' && !PENDING.includes(e.status)) return false;
      if (statusFilter === 'ACTIVE' && !ACTIVE.includes(e.status)) return false;
      if (statusFilter === 'RESOLVED' && !RESOLVED.includes(e.status)) return false;
      if (statusFilter === 'CANCELLED' && e.status !== 'CANCELLED') return false;
      if (category !== 'ALL' && e.emergency_type !== category) return false;
      if (!q) return true;
      return [e.tracking_id, e.title, e.address, e.landmark, e.emergency_type_display].some((t) => (t || '').toLowerCase().includes(q));
    });
    list.sort((a, b) => {
      if (sort === 'OLDEST') return new Date(a.created_at) - new Date(b.created_at);
      if (sort === 'SEVERITY') return (SEVERITY_RANK[b.severity] || 0) - (SEVERITY_RANK[a.severity] || 0);
      return new Date(b.created_at) - new Date(a.created_at);
    });
    return list;
  }, [items, search, statusFilter, category, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages);
  const rows = filtered.slice((current - 1) * pageSize, current * pageSize);
  const from = filtered.length ? (current - 1) * pageSize + 1 : 0;
  const to = Math.min(current * pageSize, filtered.length);
  const resetPage = (fn) => (e) => { fn(e.target.value); setPage(1); };

  const selectStyle = { padding: '9px 12px', borderRadius: 8, fontSize: 13, minWidth: 140 };

  return (
    <div style={{ background: 'var(--bg)', minHeight: '70vh', padding: '28px 20px 60px' }}>
      <div style={{ maxWidth: 1100, margin: '0 auto' }}>
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-3)', marginBottom: 10 }}>
          Citizen Portal &rsaquo; <span style={{ color: 'var(--teal-text)', fontWeight: 700 }}>My Requests</span>
        </div>

        {/* Title + buttons */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap', marginBottom: 20 }}>
          <div>
            <h1 style={{ fontSize: 30, fontWeight: 800, color: 'var(--text)', margin: 0 }}>My Emergency Requests</h1>
            <p style={{ color: 'var(--text-2)', fontSize: 14, margin: '4px 0 0' }}>View, track and manage your submitted emergency assistance requests.</p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <a href="tel:112" className="btn-dark" style={{ padding: '10px 16px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}>
              <Phone size={15} /> National SOS 112
            </a>
            <button className="btn-danger" onClick={() => navigateTo('report')} style={{ padding: '10px 16px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Plus size={15} /> Report New Emergency
            </button>
          </div>
        </div>

        {/* Summary cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 18 }}>
          <StatCard tone="total" icon={<ListChecks size={18} />} label="Total Requests" value={counts.total} hint="All requests you submitted" />
          <StatCard tone="active" icon={<Activity size={18} />} label="Active Requests" value={counts.active} hint="Being handled right now" />
          <StatCard tone="resolved" icon={<CheckCircle2 size={18} />} label="Resolved Requests" value={counts.resolved} hint="Completed rescue / aid" />
          <StatCard tone="pending" icon={<Hourglass size={18} />} label="Pending Requests" value={counts.pending} hint="Awaiting coordinator review" />
        </div>

        {/* Search + filters */}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: 12 }}>
          <div style={{ position: 'relative', flex: '1 1 260px' }}>
            <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }} />
            <input className="input-field" value={search} onChange={resetPage(setSearch)} placeholder="Search by request ID, title or place..." style={{ paddingLeft: 36 }} aria-label="Search requests" />
          </div>
          <select className="input-field" value={statusFilter} onChange={resetPage(setStatusFilter)} style={selectStyle} aria-label="Filter by status">
            <option value="ALL">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="ACTIVE">Active</option>
            <option value="RESOLVED">Resolved</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
          <select className="input-field" value={category} onChange={resetPage(setCategory)} style={selectStyle} aria-label="Filter by category">
            <option value="ALL">All Categories</option>
            {categories.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
          <select className="input-field" value={sort} onChange={resetPage(setSort)} style={selectStyle} aria-label="Sort">
            <option value="NEWEST">Newest First</option>
            <option value="OLDEST">Oldest First</option>
            <option value="SEVERITY">Highest Severity</option>
          </select>
        </div>

        {loading && <div style={{ padding: 60, textAlign: 'center', color: 'var(--text-3)' }}><Loader2 className="spin" size={24} /></div>}
        {error && <div style={{ color: 'var(--red-text)', padding: 20 }}>{error}</div>}

        {/* Empty state */}
        {!loading && !error && filtered.length === 0 && (
          <div style={{ textAlign: 'center', padding: '56px 20px', background: 'var(--surface)', border: '1px dashed var(--border)', borderRadius: 14 }}>
            <Inbox size={34} style={{ color: 'var(--text-3)' }} />
            <div style={{ fontWeight: 700, color: 'var(--text)', marginTop: 10 }}>
              {items.length === 0 ? 'You have not submitted any requests yet.' : 'No requests match your search or filters.'}
            </div>
            {items.length === 0 && (
              <button className="btn-danger" onClick={() => navigateTo('report')} style={{ marginTop: 16, padding: '10px 18px', borderRadius: 8 }}>Report an Emergency</button>
            )}
          </div>
        )}

        {/* Requests table */}
        {!loading && !error && filtered.length > 0 && (
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden', boxShadow: 'var(--shadow-sm)' }}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 760 }}>
                <thead>
                  <tr style={{ background: 'var(--surface-2)', textAlign: 'left' }}>
                    {['Request ID', 'Emergency type & landmark', 'Date submitted (IST)', 'Status & triage', 'Actions'].map((h) => (
                      <th key={h} style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)', fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-3)' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((e) => (
                    <tr key={e.id} style={{ borderTop: '1px solid var(--border)' }}>
                      <td style={{ padding: '14px 16px', fontFamily: 'var(--font-mono)', fontSize: 12, fontWeight: 700, color: 'var(--royal-text)', whiteSpace: 'nowrap' }}>{e.tracking_id}</td>
                      <td style={{ padding: '14px 16px' }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{e.emergency_type_display || e.emergency_type}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-3)', display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                          <MapPin size={12} /> {e.landmark || e.address || 'Location not given'}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-3)', display: 'flex', alignItems: 'center', gap: 4 }}>
                          <Users size={12} /> {e.affected_people_count || 1} affected
                        </div>
                      </td>
                      <td style={{ padding: '14px 16px', whiteSpace: 'nowrap' }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>{fmtDate(e.created_at)}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-3)', display: 'flex', alignItems: 'center', gap: 4 }}><Clock size={12} /> {fmtTime(e.created_at)}</div>
                      </td>
                      <td style={{ padding: '14px 16px' }}>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <span style={chip(STATUS_STYLE[e.status] || STATUS_STYLE.DEFAULT)}>{e.status_display || e.status}</span>
                          <span style={chip(SEVERITY_STYLE[e.severity] || SEVERITY_STYLE.LOW)}>{e.severity_display || e.severity}</span>
                        </div>
                      </td>
                      <td style={{ padding: '14px 16px' }}>
                        <button className="btn-outline" onClick={() => setDetailId(e.id)} style={{ padding: '7px 12px', borderRadius: 8, fontSize: 12, display: 'flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}>
                          <FileText size={13} /> View Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Footer: count + rows per page + pager */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 16px', borderTop: '1px solid var(--border)', fontSize: 12, color: 'var(--text-3)' }}>
              <span>Showing {from} to {to} of {filtered.length} request{filtered.length === 1 ? '' : 's'}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <label>Rows
                  <select className="input-field" value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }} style={{ padding: '4px 8px', marginLeft: 6, width: 'auto', display: 'inline-block' }}>
                    {[5, 10, 20].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
                <button className="btn-outline" disabled={current <= 1} onClick={() => setPage(current - 1)} aria-label="Previous page" style={{ padding: '5px 8px', borderRadius: 6 }}><ChevronLeft size={14} /></button>
                <span>Page {current} of {pages}</span>
                <button className="btn-outline" disabled={current >= pages} onClick={() => setPage(current + 1)} aria-label="Next page" style={{ padding: '5px 8px', borderRadius: 6 }}><ChevronRight size={14} /></button>
              </div>
            </div>
          </div>
        )}
      </div>

      {detailId && <DetailModal id={detailId} onClose={() => setDetailId(null)} />}
    </div>
  );
}