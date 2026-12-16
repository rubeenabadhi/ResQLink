import React, { useEffect, useMemo, useState } from 'react';
import useAutoRefresh from '../../hooks/useAutoRefresh.js';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import { EmptyState, LoadingBlock, ErrorBlock, Segmented } from '../../components/admin/AdminParts.jsx';
import { PAGE_MAX, STATUS_STYLE, SEVERITY_STYLE, chip, fmtDateTime } from '../../components/RequestParts.jsx';
import { MapPin, ChevronRight, CheckCircle2, Hourglass, ClipboardList, Search, History } from 'lucide-react';

const card = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, boxShadow: 'var(--shadow-sm)' };
const CLOSED = ['RESOLVED', 'CANCELLED'];

export default function MyAssignmentsPage() {
  const { navigateTo, pageParams } = useAuth();
  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState(pageParams?.tab || 'ACTIVE');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (pageParams?.tab) setTab(pageParams.tab);
  }, [pageParams?.tab]);

  // silent = background refresh: no spinner, and a failed refresh keeps the list on screen
  const load = (silent = false) => {
    if (!silent) { setError(''); setLoading(true); }
    api.getMyOffers()
      .then((data) => setOffers(data?.results || []))
      .catch((e) => { if (!silent) setError(e.message || 'Could not load your assignments right now.'); })
      .finally(() => { if (!silent) setLoading(false); });
  };
  useEffect(() => { load(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useAutoRefresh(() => load(true), 8000);   // new requests and decisions appear without a reload

  const active = useMemo(
    () => offers.filter((o) => o.status === 'CONFIRMED' && !CLOSED.includes(o.emergency?.status)),
    [offers]
  );
  const pending = useMemo(
    () => offers.filter((o) => o.status === 'PENDING' && !CLOSED.includes(o.emergency?.status)),
    [offers]
  );
  const history = useMemo(
    () => offers.filter((o) => CLOSED.includes(o.emergency?.status) || o.status === 'DECLINED'),
    [offers]
  );

  const currentList = useMemo(() => {
    const base = tab === 'ACTIVE' ? active : tab === 'PENDING' ? pending : history;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((o) => {
      const e = o.emergency || {};
      return [e.tracking_id, e.title, e.address, e.landmark, e.emergency_type_display].some((v) =>
        (v || '').toLowerCase().includes(q)
      );
    });
  }, [tab, active, pending, history, search]);

  const Row = ({ offer }) => {
    const e = offer.emergency;
    return (
      <div style={{ ...card, padding: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
            <span style={chip(STATUS_STYLE[e.status] || STATUS_STYLE.DEFAULT)}>{e.status_display || e.status}</span>
            <span style={chip(SEVERITY_STYLE[e.severity] || SEVERITY_STYLE.LOW)}>{e.severity_display || e.severity}</span>
            {offer.status === 'DECLINED' && (
              <span style={chip({ bg: 'var(--surface-3)', color: 'var(--text-3)', border: 'var(--border)' })}>Offer Not Taken</span>
            )}
          </div>
          <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>{e.emergency_type_display || e.emergency_type}</div>
          <div className="font-mono" style={{ fontSize: 11.5, color: 'var(--royal-text)', fontWeight: 700, margin: '2px 0 6px' }}>{e.tracking_id}</div>
          <div style={{ fontSize: 12.5, color: 'var(--text-2)', display: 'flex', gap: 6, alignItems: 'flex-start' }}>
            <MapPin size={13} style={{ marginTop: 2, flexShrink: 0 }} /> {e.landmark || e.address || 'Location not given'}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 6 }}>
            Offered {fmtDateTime(offer.created_at)}
            {offer.decided_at && ` · Updated ${fmtDateTime(offer.decided_at)}`}
          </div>
        </div>
        <button type="button" className="btn-outline" onClick={() => navigateTo('volunteer-available-details', { id: e.id })}
          style={{ padding: '9px 14px', borderRadius: 8, fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}>
          View Details <ChevronRight size={14} />
        </button>
      </div>
    );
  };

  return (
    <div className="animate-fade-in" style={{ background: 'var(--bg)', minHeight: '70vh', padding: '24px 20px 60px' }}>
      <div style={{ maxWidth: PAGE_MAX, margin: '0 auto' }}>
        <div style={{ marginBottom: 20 }}>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-3)', marginBottom: 6 }}>
            Volunteer Portal &rsaquo; <span style={{ color: 'var(--teal-text)', fontWeight: 700 }}>My Assignments &amp; History</span>
          </div>
          <h1 style={{ fontSize: 26, fontWeight: 800, color: 'var(--text)', margin: 0 }}>My Assignments &amp; History</h1>
          <p style={{ color: 'var(--text-2)', fontSize: 14, margin: '4px 0 0' }}>Track your active missions, pending approvals, and completed response history.</p>
        </div>

        <div style={{ ...card, padding: 14, marginBottom: 18, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: 'ACTIVE', label: `Active (${active.length})` },
              { value: 'PENDING', label: `Awaiting Approval (${pending.length})` },
              { value: 'HISTORY', label: `History (${history.length})` },
            ]}
          />
          <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 340 }}>
            <Search size={15} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }} />
            <input className="input-field" value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Emergency ID or place..." style={{ paddingLeft: 34 }} aria-label="Search assignments" />
          </div>
        </div>

        {loading && <LoadingBlock text="Loading your assignments…" />}
        {error && <ErrorBlock message={error} onRetry={load} />}

        {!loading && !error && (
          currentList.length === 0 ? (
            <div style={{ ...card, padding: 12 }}>
              <EmptyState
                icon={tab === 'ACTIVE' ? ClipboardList : tab === 'PENDING' ? Hourglass : History}
                text={search.trim()
                  ? 'No missions match your search.'
                  : tab === 'ACTIVE'
                    ? 'No active assignments right now.'
                    : tab === 'PENDING'
                      ? 'No offers awaiting approval.'
                      : 'No completed or past missions yet.'}
              />
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 12 }}>
              {currentList.map((o) => <Row key={o.id} offer={o} />)}
            </div>
          )
        )}
      </div>
    </div>
  );
}