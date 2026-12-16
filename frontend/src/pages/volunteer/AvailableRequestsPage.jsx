import React, { useEffect, useMemo, useState } from 'react';
import useAutoRefresh from '../../hooks/useAutoRefresh.js';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import { EmptyState, LoadingBlock, ErrorBlock } from '../../components/admin/AdminParts.jsx';
import { PAGE_MAX, STATUS_STYLE, SEVERITY_STYLE, chip } from '../../components/RequestParts.jsx';
import {
  MapPin, Users, ArrowRight, ListChecks, Search, SlidersHorizontal, RotateCcw, Clock,
  Siren, Flame, ShieldAlert, CheckCircle2, ChevronLeft, ChevronRight, Info, BadgeCheck, Inbox,
} from 'lucide-react';

const PAGE_SIZE = 4;                                              // cards per page, like the design
const SEVERITY_RANK = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };   // lower = more urgent
// Colour of the card's left edge by priority
const EDGE = {
  CRITICAL: 'var(--border-critical)', HIGH: 'var(--red-text)', MEDIUM: 'var(--amber-text)', LOW: 'var(--teal-text)',
};
// What the volunteer should understand from each stage of an open request
const STAGE_TEXT = {
  REPORTED: 'Reported · Awaiting verification',
  VERIFIED: 'Verified · Awaiting assignment',
  ACKNOWLEDGED: 'Acknowledged · Awaiting assignment',
};

// "12 min ago", "3 hr ago", "2 days ago"
const timeAgo = (iso) => {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  const days = Math.floor(hrs / 24);
  return `${days} day${days > 1 ? 's' : ''} ago`;
};

const CSS = `
.av-filters { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)) auto auto; gap: 12px; align-items: end; }
.av-cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
.av-label { font-size: 10px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--text-3); margin-bottom: 5px; }
.av-input { width: 100%; box-sizing: border-box; padding: 9px 11px; border-radius: 8px; border: 1px solid var(--border-input);
  background: var(--surface); color: var(--text); font-size: 13px; }
@media (max-width: 900px) {
  .av-filters { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .av-cards { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 520px) { .av-filters { grid-template-columns: minmax(0, 1fr); } }
`;

const card = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, boxShadow: 'var(--shadow-sm)' };

// Every open emergency request a verified volunteer can offer to help with.
// The backend sends the whole open list; search, filters, sorting and paging happen here in the browser.
export default function AvailableRequestsPage() {
  const { navigateTo, user } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // "draft" is what the volunteer is typing; "applied" is what the list uses (set by Apply Filters)
  const EMPTY = { q: '', category: 'ALL', severity: 'ALL', date: 'ALL' };
  const [draft, setDraft] = useState(EMPTY);
  const [applied, setApplied] = useState(EMPTY);
  const [sort, setSort] = useState('RECENT');
  const [page, setPage] = useState(1);

  // silent = background refresh: no spinner, and a failed refresh keeps the list on screen
  const load = (silent = false) => {
    if (!silent) { setError(''); setLoading(true); }
    api.getAvailableEmergencies()
      .then((data) => setItems(data?.results || []))
      .catch((e) => { if (!silent) setError(e.message || 'Could not load available requests right now.'); })
      .finally(() => { if (!silent) setLoading(false); });
  };
  useEffect(() => { load(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useAutoRefresh(() => load(true), 8000);   // new requests and decisions appear without a reload

  // Category choices come from the requests that are actually open
  const categories = useMemo(() => {
    const map = new Map();
    items.forEach((e) => map.set(e.emergency_type, e.emergency_type_display || e.emergency_type));
    return [...map.entries()];
  }, [items]);

  // Filter -> sort
  const filtered = useMemo(() => {
    const q = applied.q.trim().toLowerCase();
    const now = Date.now();
    const list = items.filter((e) => {
      if (applied.category !== 'ALL' && e.emergency_type !== applied.category) return false;
      if (applied.severity !== 'ALL' && e.severity !== applied.severity) return false;
      if (applied.date === 'TODAY' && new Date(e.created_at).toDateString() !== new Date().toDateString()) return false;
      if (applied.date === '7D' && now - new Date(e.created_at).getTime() > 7 * 86400000) return false;
      if (q) {
        const hay = [e.tracking_id, e.title, e.emergency_type_display, e.address, e.landmark, e.description].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return list.sort((a, b) => {
      if (sort === 'PRIORITY') {
        const d = (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9);
        if (d) return d;
      }
      return new Date(b.created_at) - new Date(a.created_at);
    });
  }, [items, applied, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const shown = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const from = filtered.length ? (current - 1) * PAGE_SIZE + 1 : 0;
  const to = Math.min(current * PAGE_SIZE, filtered.length);

  const apply = () => { setApplied(draft); setPage(1); };
  const reset = () => { setDraft(EMPTY); setApplied(EMPTY); setPage(1); };

  return (
    <div className="animate-fade-in" style={{ background: 'var(--bg)', minHeight: '70vh', padding: '24px 20px 60px' }}>
      <style>{CSS}</style>
      <div style={{ maxWidth: PAGE_MAX, margin: '0 auto' }}>

        {/* Breadcrumb */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-3)', marginBottom: 8 }}>
          <span>Volunteer Portal</span> &rsaquo; <span style={{ color: 'var(--teal-text)', fontWeight: 700 }}>Available Requests</span>
          {user?.is_verified && (
            <span style={{ ...chip({ bg: 'var(--green-soft)', color: 'var(--green-text)', border: 'var(--border-green)' }), display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <BadgeCheck size={11} /> Verified volunteer
            </span>
          )}
        </div>

        {/* Title + open queue counter */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
          <div>
            <h1 style={{ fontSize: 28, fontWeight: 800, color: 'var(--text)', margin: 0, letterSpacing: '-0.02em' }}>Available Emergency Requests</h1>
            <p style={{ color: 'var(--text-2)', fontSize: 14, margin: '4px 0 0' }}>Browse open requests and review their details before offering to help.</p>
          </div>
          {!loading && !error && (
            <div style={{ ...card, padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 10 }}>
              <Inbox size={18} color="var(--teal-text)" />
              <div>
                <div className="av-label" style={{ margin: 0 }}>Open queue</div>
                <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>{items.length} Request{items.length === 1 ? '' : 's'}</div>
              </div>
            </div>
          )}
        </div>

        {loading && <LoadingBlock text="Loading available requests…" />}
        {error && <ErrorBlock message={error} onRetry={load} />}

        {!loading && !error && (
          <>
            {/* Filter bar */}
            <form onSubmit={(ev) => { ev.preventDefault(); apply(); }} style={{ ...card, padding: 18, marginBottom: 14 }}>
              <div style={{ position: 'relative', marginBottom: 14 }}>
                <Search size={15} color="var(--text-3)" style={{ position: 'absolute', left: 12, top: 11 }} />
                <input className="av-input" style={{ paddingLeft: 34 }} placeholder="Search by request ID, emergency type or location…"
                  value={draft.q} onChange={(ev) => setDraft({ ...draft, q: ev.target.value })} />
              </div>
              <div className="av-filters">
                <div>
                  <div className="av-label">Category</div>
                  <select className="av-input" value={draft.category} onChange={(ev) => setDraft({ ...draft, category: ev.target.value })}>
                    <option value="ALL">All Categories</option>
                    {categories.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
                  </select>
                </div>
                <div>
                  <div className="av-label">Priority</div>
                  <select className="av-input" value={draft.severity} onChange={(ev) => setDraft({ ...draft, severity: ev.target.value })}>
                    <option value="ALL">All Priorities</option>
                    <option value="CRITICAL">Critical</option>
                    <option value="HIGH">High</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="LOW">Low</option>
                  </select>
                </div>
                <div>
                  <div className="av-label">Reported</div>
                  <select className="av-input" value={draft.date} onChange={(ev) => setDraft({ ...draft, date: ev.target.value })}>
                    <option value="ALL">Any time</option>
                    <option value="TODAY">Today</option>
                    <option value="7D">Last 7 days</option>
                  </select>
                </div>
                <button type="submit" className="btn-dark" style={{ padding: '10px 18px', borderRadius: 8, fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
                  <SlidersHorizontal size={14} /> Apply Filters
                </button>
                <button type="button" className="btn-outline" onClick={reset} style={{ padding: '10px 14px', borderRadius: 8, fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <RotateCcw size={13} /> Reset
                </button>
              </div>
            </form>

            {/* Explains what "offering to help" does */}
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', background: 'var(--royal-soft)', border: '1px solid var(--border-primary)', borderRadius: 12, padding: '12px 16px', fontSize: 13, color: 'var(--text-2)', marginBottom: 16 }}>
              <Info size={16} color="var(--royal-text)" style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                <b style={{ color: 'var(--text)' }}>Volunteer note:</b> Offering to help does not assign you automatically.
                A coordinator reviews every offer and confirms the volunteer for each request.
              </div>
            </div>

            {/* Count + sort */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
              <div style={{ fontSize: 12.5, color: 'var(--text-3)' }}>
                Showing <b style={{ color: 'var(--text)' }}>{from}&ndash;{to}</b> of <b style={{ color: 'var(--text)' }}>{filtered.length}</b> available request{filtered.length === 1 ? '' : 's'}
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--text-3)' }}>
                Sort by
                <select className="av-input" style={{ width: 'auto' }} value={sort} onChange={(ev) => { setSort(ev.target.value); setPage(1); }}>
                  <option value="RECENT">Most recent</option>
                  <option value="PRIORITY">Highest priority</option>
                </select>
              </label>
            </div>

            {filtered.length === 0 && (
              <div style={{ ...card, padding: 10 }}>
                <EmptyState icon={ListChecks} text={items.length ? 'No requests match these filters.' : 'There are no open emergency requests right now.'} />
              </div>
            )}

            {/* Request cards */}
            <div className="av-cards">
              {shown.map((e) => (
                <article key={e.id} style={{ ...card, padding: '16px 18px', borderLeft: `4px solid ${EDGE[e.severity] || 'var(--border)'}`, display: 'flex', flexDirection: 'column' }}>
                  {/* ID, category, priority, age */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                    <span className="font-mono" style={{ fontSize: 11, fontWeight: 700, color: 'var(--royal-text)' }}>{e.tracking_id}</span>
                    <span style={chip({ bg: 'var(--royal-soft)', color: 'var(--royal-text)', border: 'var(--border-primary)' })}>{e.emergency_type_display || e.emergency_type}</span>
                    <span style={chip(SEVERITY_STYLE[e.severity] || SEVERITY_STYLE.LOW)}>{e.severity_display || e.severity} priority</span>
                    <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-3)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Clock size={11} /> {timeAgo(e.created_at)}
                    </span>
                  </div>

                  <div style={{ fontSize: 16.5, fontWeight: 800, color: 'var(--text)', lineHeight: 1.3 }}>{e.title}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--royal-text)', display: 'flex', gap: 5, alignItems: 'flex-start', margin: '6px 0 8px' }}>
                    <MapPin size={13} style={{ marginTop: 2, flexShrink: 0 }} /> {e.landmark || e.address || 'Location not given'}
                  </div>
                  {e.description && (
                    <div style={{ fontSize: 13, fontStyle: 'italic', color: 'var(--text-2)', lineHeight: 1.55, marginBottom: 10, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                      &ldquo;{e.description}&rdquo;
                    </div>
                  )}

                  {/* Quick facts */}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
                    <span style={{ ...chip({ bg: 'var(--surface-3)', color: 'var(--text-2)', border: 'var(--border)' }), textTransform: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Users size={11} /> {e.affected_people_count || 1} affected
                    </span>
                    {e.requires_ambulance && <span style={{ ...chip(SEVERITY_STYLE.HIGH), textTransform: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}><Siren size={11} /> Ambulance</span>}
                    {e.requires_fire_service && <span style={{ ...chip(SEVERITY_STYLE.HIGH), textTransform: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}><Flame size={11} /> Fire service</span>}
                    {e.requires_police && <span style={{ ...chip(SEVERITY_STYLE.HIGH), textTransform: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}><ShieldAlert size={11} /> Police</span>}
                  </div>

                  {/* Stage + action */}
                  <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: (STATUS_STYLE[e.status] || STATUS_STYLE.DEFAULT).color, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <CheckCircle2 size={13} /> {STAGE_TEXT[e.status] || e.status_display || e.status}
                    </span>
                    <button type="button" className="btn-dark" onClick={() => navigateTo('volunteer-available-details', { id: e.id })}
                      style={{ padding: '8px 14px', borderRadius: 8, fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
                      View Details <ArrowRight size={13} />
                    </button>
                  </div>
                </article>
              ))}
            </div>

            {/* Pagination */}
            {filtered.length > PAGE_SIZE && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 20 }}>
                <div style={{ fontSize: 12, color: 'var(--text-3)' }}>Showing {from}&ndash;{to} of {filtered.length} requests</div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <button type="button" className="btn-outline" disabled={current === 1} onClick={() => setPage(current - 1)}
                    style={{ padding: '6px 10px', borderRadius: 8, fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 3 }}><ChevronLeft size={13} /> Previous</button>
                  {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
                    <button key={n} type="button" onClick={() => setPage(n)} className={n === current ? 'btn-dark' : 'btn-outline'}
                      style={{ minWidth: 32, padding: '6px 0', borderRadius: 8, fontSize: 12 }}>{n}</button>
                  ))}
                  <button type="button" className="btn-outline" disabled={current === pages} onClick={() => setPage(current + 1)}
                    style={{ padding: '6px 10px', borderRadius: 8, fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 3 }}>Next <ChevronRight size={13} /></button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
