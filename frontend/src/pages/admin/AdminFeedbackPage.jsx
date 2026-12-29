import React, { useCallback, useEffect, useState } from 'react';
import { Star, Search, FilterX, ThumbsUp, Smile, MessageSquareWarning, ChevronRight, Users } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import usePersistedState from '../../hooks/usePersistedState.js';
import AdminLayout from '../../components/admin/AdminLayout.jsx';
import { AdminStat, EmptyState, ErrorBlock, LoadingBlock, Segmented, PaginationBar, num } from '../../components/admin/AdminParts.jsx';
import { fmtDateTime } from '../../components/RequestParts.jsx';

// Rating filters. "LOW" = 1 or 2 stars, i.e. the complaints an Admin should look at first
const FILTERS = [
  { value: '', label: 'All' },
  { value: 'LOW', label: 'Low (1-2)' },
  { value: '3', label: '3 stars' },
  { value: '4', label: '4 stars' },
  { value: '5', label: '5 stars' },
];

const COURTESY = { YES: 'Courteous', NO: 'Not courteous', NOT_SURE: 'Not sure' };

// Colour of a rating: red for complaints, amber for average, green for good
const ratingTone = (r) => (r <= 2 ? { bg: 'var(--red-soft)', fg: 'var(--red-text)', bd: 'var(--border-red)' }
  : r === 3 ? { bg: 'var(--amber-soft)', fg: 'var(--amber-text)', bd: 'var(--border-amber)' }
  : { bg: 'var(--green-soft)', fg: 'var(--green-text)', bd: 'var(--border-green)' });

// Five stars with the first `value` filled
function Stars({ value, size = 15 }) {
  return (
    <span aria-label={`${value} out of 5 stars`} style={{ display: 'inline-flex', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={size} style={{ color: n <= value ? '#f59e0b' : 'var(--border-input)' }} fill={n <= value ? '#f59e0b' : 'none'} />
      ))}
    </span>
  );
}

export default function AdminFeedbackPage() {
  const { navigateTo } = useAuth();
  const [rating, setRating] = usePersistedState('feedback.rating', '');
  const [search, setSearch] = usePersistedState('feedback.q', '');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePersistedState('feedback.pageSize', 10);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => { setPage(1); }, [rating, search, pageSize]);

  const load = useCallback(() => {
    let stale = false;
    setLoading(true);
    setError('');
    api.adminFeedback({ rating, q: search.trim(), page, page_size: pageSize })
      .then((res) => { if (!stale) setData(res); })
      .catch((e) => { if (!stale) setError(e.message || 'Could not load feedback.'); })
      .finally(() => { if (!stale) setLoading(false); });
    return () => { stale = true; };
  }, [rating, search, page, pageSize]);
  useEffect(() => load(), [load]);

  const sum = data?.summary;
  const dist = sum?.distribution || {};
  const pct = (v) => (v === null || v === undefined ? '—' : `${v}%`);

  return (
    <AdminLayout active="admin-feedback" title="Complaints & Feedback"
      subtitle="What reporters said about the help they received after their request was resolved.">
      {/* Summary cards: always over all feedback, so they do not change when you filter the list */}
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', marginBottom: 18 }}>
        <AdminStat tone="orange" icon={<Star size={17} />} label="Average Rating" value={sum ? (sum.average ?? '—') : '…'}
          hint={sum ? `From ${num(sum.total)} review${sum.total === 1 ? '' : 's'}` : ''} onClick={() => setRating('')} />
        <AdminStat tone="green" icon={<ThumbsUp size={17} />} label="Fast & Helpful" value={sum ? pct(sum.helpful_pct) : '…'}
          hint="Said the response was helpful" />
        <AdminStat tone="blue" icon={<Smile size={17} />} label="Courteous Team" value={sum ? pct(sum.courteous_pct) : '…'}
          hint="Said the responders were courteous" />
        <AdminStat tone="red" icon={<MessageSquareWarning size={17} />} label="Low Ratings" value={sum ? num(sum.low_ratings) : '…'}
          hint="1 or 2 stars, review these first" onClick={() => setRating('LOW')} />
      </div>

      {/* How the ratings are spread (clicking a row filters the list) */}
      {sum && sum.total > 0 && (
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, boxShadow: 'var(--shadow-sm)', padding: 16, marginBottom: 18 }}>
          <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--text)', marginBottom: 10 }}>Rating breakdown</div>
          <div style={{ display: 'grid', gap: 7 }}>
            {[5, 4, 3, 2, 1].map((n) => {
              const count = dist[n] || 0;
              const tone = ratingTone(n);
              return (
                <button key={n} type="button" onClick={() => setRating(String(n))} aria-label={`Show ${n} star feedback`}
                  style={{ display: 'grid', gridTemplateColumns: '44px 1fr 34px', gap: 10, alignItems: 'center', background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}>
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-2)' }}>{n} star{n === 1 ? '' : 's'}</span>
                  <span style={{ height: 9, borderRadius: 999, background: 'var(--surface-3)', overflow: 'hidden' }}>
                    <span style={{ display: 'block', height: '100%', width: `${(count / sum.total) * 100}%`, background: tone.fg, borderRadius: 999 }} />
                  </span>
                  <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--text)', textAlign: 'right' }}>{count}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, boxShadow: 'var(--shadow-sm)' }}>
        <div style={{ padding: 16, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', borderBottom: '1px solid var(--border)' }}>
          <div style={{ position: 'relative', flex: '1 1 250px', maxWidth: 340 }}>
            <Search size={15} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }} />
            <input className="input-field" value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by EMG ID, reporter or comment" style={{ paddingLeft: 34, fontSize: 13 }} aria-label="Search feedback" />
          </div>
          <Segmented label="Rating" value={rating} onChange={setRating} options={FILTERS} />
          {(rating || search) && (
            <button type="button" className="btn-outline" onClick={() => { setRating(''); setSearch(''); }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', fontSize: 12.5 }}>
              <FilterX size={14} /> Reset
            </button>
          )}
        </div>

        {error && <div style={{ padding: 16 }}><ErrorBlock message={error} onRetry={load} /></div>}
        {!error && !data && loading && <LoadingBlock />}
        {data && !error && (data.results.length === 0 ? (
          <EmptyState icon={Star} text={sum.total === 0 ? 'No feedback yet. It appears here after a reporter rates a resolved request.' : 'No feedback matches this filter.'} />
        ) : (
          <div style={{ display: 'grid', gap: 12, padding: 16, opacity: loading ? 0.6 : 1, transition: 'opacity .15s' }}>
            {data.results.map((f) => {
              const tone = ratingTone(f.rating);
              return (
                <div key={f.id} style={{ border: `1px solid ${tone.bd}`, borderLeft: `4px solid ${tone.fg}`, borderRadius: 12, padding: 14, background: 'var(--surface)' }}>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                      <Stars value={f.rating} />
                      <span style={{ background: tone.bg, color: tone.fg, fontWeight: 800, fontSize: 11.5, padding: '2px 9px', borderRadius: 999 }}>{f.rating}/5</span>
                      <span className="font-mono" style={{ fontSize: 12, fontWeight: 700, color: 'var(--royal-text)' }}>{f.tracking_id}</span>
                    </div>
                    <span style={{ fontSize: 12, color: 'var(--text-3)' }}>{fmtDateTime(f.created_at)}</span>
                  </div>

                  <div style={{ fontWeight: 700, color: 'var(--text)', marginTop: 8 }}>{f.title}</div>
                  <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 2 }}>
                    By <strong>{f.reporter_name}</strong>
                    {f.volunteers.length > 0 && (
                      <span style={{ marginLeft: 10, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Users size={13} /> Team: {f.volunteers.join(', ')}
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                    {f.response_helpful !== null && f.response_helpful !== undefined && (
                      <span style={{ fontSize: 12, fontWeight: 700, padding: '3px 10px', borderRadius: 999,
                        background: f.response_helpful ? 'var(--green-soft)' : 'var(--red-soft)', color: f.response_helpful ? 'var(--green-text)' : 'var(--red-text)' }}>
                        {f.response_helpful ? 'Fast & helpful' : 'Not fast / helpful'}
                      </span>
                    )}
                    {f.responders_courteous && (
                      <span style={{ fontSize: 12, fontWeight: 700, padding: '3px 10px', borderRadius: 999,
                        background: f.responders_courteous === 'YES' ? 'var(--green-soft)' : f.responders_courteous === 'NO' ? 'var(--red-soft)' : 'var(--surface-3)',
                        color: f.responders_courteous === 'YES' ? 'var(--green-text)' : f.responders_courteous === 'NO' ? 'var(--red-text)' : 'var(--text-2)' }}>
                        {COURTESY[f.responders_courteous]}
                      </span>
                    )}
                  </div>

                  {f.comment && (
                    <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 10, background: 'var(--surface-2)', fontSize: 13.5, color: 'var(--text)', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
                      “{f.comment}”
                    </div>
                  )}

                  <div style={{ marginTop: 12 }}>
                    <button type="button" className="btn-outline" onClick={() => navigateTo('admin-emergency-offers', { id: f.emergency_id })}
                      style={{ padding: '6px 11px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      View request <ChevronRight size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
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
            label="reviews"
          />
        )}
      </div>
    </AdminLayout>
  );
}
