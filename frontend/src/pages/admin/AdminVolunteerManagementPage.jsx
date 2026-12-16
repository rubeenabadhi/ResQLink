import React, { useCallback, useEffect, useRef, useState } from 'react';
import usePersistedState from '../../hooks/usePersistedState.js';
import { Search, HeartHandshake, ShieldCheck, Hourglass, Sparkles, FilterX } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import AdminLayout from '../../components/admin/AdminLayout.jsx';
import {
  AdminStat, EmptyState, ErrorBlock, Initials, LoadingBlock, Pager, Segmented, num,
} from '../../components/admin/AdminParts.jsx';

const VERIFICATION = [
  { value: '', label: 'All Verification' },
  { value: 'verified', label: 'Verified' },
  { value: 'pending', label: 'Pending' },
];
const AVAILABILITY = [
  { value: '', label: 'All Availability' },
  { value: 'available', label: 'Available' },
  { value: 'unavailable', label: 'Unavailable' },
];

function useDebounced(value, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

// A dedicated, volunteer-only view of the same Admin user directory — the generic User
// Management page handles blocking/unblocking any account, this one is built around the
// things specific to volunteers: skills, vehicle type, accreditation state and availability.
export default function AdminVolunteerManagementPage() {
  const { navigateTo } = useAuth();
  // Filters, search and page are remembered, so Back from a Details page returns to the same list view
  const [verification, setVerification] = usePersistedState('volunteers.verification', '');
  const [availability, setAvailability] = usePersistedState('volunteers.availability', '');
  const [search, setSearch] = usePersistedState('volunteers.search', '');
  const [pageSize, setPageSize] = usePersistedState('volunteers.pageSize', 10);
  const [page, setPage] = usePersistedState('volunteers.page', 1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const q = useDebounced(search.trim());

  // Any filter change goes back to page 1 (compared by value so the restored page survives the first render)
  const filterSig = JSON.stringify([verification, availability, q, pageSize]);
  const prevSig = useRef(filterSig);
  useEffect(() => { if (prevSig.current !== filterSig) { prevSig.current = filterSig; setPage(1); } }, [filterSig]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(() => {
    let stale = false;
    setLoading(true);
    setError('');
    api.adminUsers({
      role: 'VOLUNTEER',
      status: verification || undefined,
      availability: availability || undefined,
      q, page, page_size: pageSize, ordering: '-created_at',
    })
      .then((res) => { if (!stale) setData(res); })
      .catch((e) => { if (!stale) setError(e.message || 'Could not load the volunteer roster.'); })
      .finally(() => { if (!stale) setLoading(false); });
    return () => { stale = true; };
  }, [verification, availability, q, page, pageSize]);
  useEffect(() => load(), [load]);

  const s = data?.summary;
  const filtered = Boolean(verification || availability || q);
  const clear = () => { setVerification(''); setAvailability(''); setSearch(''); };
  const from = data && data.count ? (data.page - 1) * data.page_size + 1 : 0;
  const to = data ? Math.min(data.page * data.page_size, data.count) : 0;

  return (
    <AdminLayout active="admin-volunteers" title="Volunteer Management"
      subtitle="Screen, review and track the credentialed volunteers on the ResQLink network.">
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', marginBottom: 18 }}>
        <AdminStat tone="blue" icon={<HeartHandshake size={17} />} label="Total Volunteers" value={s ? num(s.volunteers) : '…'} hint="Registered on the network" />
        <AdminStat tone="green" icon={<ShieldCheck size={17} />} label="Verified Volunteers" value={s ? num(s.verified_volunteers) : '…'} hint={s ? `${s.volunteers ? ((s.verified_volunteers * 100) / s.volunteers).toFixed(0) : 0}% accredited` : ''} />
        <AdminStat tone="orange" icon={<Hourglass size={17} />} label="Pending Verification" value={s ? num(s.pending) : '…'} hint="Awaiting an Admin decision" tag={s?.pending ? 'Review' : undefined}
          onClick={() => setVerification('pending')} />
        <AdminStat tone="green" icon={<Sparkles size={17} />} label="Available Standby" value={s ? num(s.available_volunteers) : '…'} hint="Verified and ready for assignment"
          onClick={() => setAvailability('available')} />
      </div>

      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, boxShadow: 'var(--shadow-sm)' }}>
        <div style={{ padding: 16, display: 'grid', gap: 12, borderBottom: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: '1 1 280px' }}>
              <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }} />
              <input className="input-field" type="search" value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by volunteer ID, name, email or phone number" aria-label="Search volunteers"
                style={{ width: '100%', paddingLeft: 36, boxSizing: 'border-box' }} />
            </div>
            <button type="button" className="btn-outline" onClick={clear} disabled={!filtered} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <FilterX size={15} /> Clear Filters
            </button>
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Segmented label="Verification" value={verification} onChange={setVerification} options={VERIFICATION} />
            <Segmented label="Availability" value={availability} onChange={setAvailability} options={AVAILABILITY} />
          </div>
        </div>

        {error && <div style={{ padding: 16 }}><ErrorBlock message={error} onRetry={load} /></div>}
        {!error && !data && loading && <LoadingBlock />}
        {data && !error && (data.results.length === 0 ? (
          <EmptyState icon={HeartHandshake} text={q ? `No volunteer matches “${q}”.` : 'No volunteers in this list.'} />
        ) : (
          <div style={{ overflowX: 'auto', opacity: loading ? 0.6 : 1, transition: 'opacity .15s' }}>
            <table className="table">
              <thead><tr><th>Volunteer ID</th><th>Name</th><th>Phone Number</th><th>Skills</th><th>Verification</th><th>Availability</th><th>Actions</th></tr></thead>
              <tbody>
                {data.results.map((u) => {
                  const skills = (u.skills || '').split(',').map((s) => s.trim()).filter(Boolean);
                  return (
                    <tr key={u.id} style={!u.is_active ? { background: 'var(--red-soft)' } : undefined}>
                      <td className="font-mono" style={{ fontSize: 11.5, fontWeight: 700, whiteSpace: 'nowrap', color: 'var(--text-2)' }}>{u.display_id}</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 150 }}>
                          <Initials name={u.full_name} size={34} />
                          <div>
                            <div style={{ fontWeight: 800, color: 'var(--text)' }}>{u.full_name}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-3)' }}>{u.city || 'City not given'}</div>
                          </div>
                        </div>
                      </td>
                      <td style={{ color: 'var(--text-2)', whiteSpace: 'nowrap' }}>{u.phone_number || '—'}</td>
                      <td style={{ maxWidth: 220 }}>
                        {skills.length ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                            {skills.slice(0, 2).map((sk) => (
                              <span key={sk} style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 6, background: 'var(--teal-soft)', color: 'var(--teal-text)', border: '1px solid var(--border-teal)' }}>{sk}</span>
                            ))}
                            {skills.length > 2 && <span style={{ fontSize: 11, color: 'var(--text-3)' }}>+{skills.length - 2}</span>}
                          </div>
                        ) : <span style={{ color: 'var(--text-3)', fontSize: 12 }}>None listed</span>}
                      </td>
                      <td>
                        {!u.is_active && !u.is_verified ? (
                          <span style={{ fontSize: 11.5, fontWeight: 700, padding: '3px 9px', borderRadius: 999, background: 'var(--red-soft)', color: 'var(--red-text)', border: '1px solid var(--border-red)' }}>Rejected</span>
                        ) : u.is_verified ? (
                          <span style={{ fontSize: 11.5, fontWeight: 700, padding: '3px 9px', borderRadius: 999, background: 'var(--green-soft)', color: 'var(--green-text)', border: '1px solid var(--border-green)' }}>Verified</span>
                        ) : (
                          <span style={{ fontSize: 11.5, fontWeight: 700, padding: '3px 9px', borderRadius: 999, background: 'var(--amber-soft)', color: 'var(--amber-text)', border: '1px solid var(--border-amber)' }}>Pending</span>
                        )}
                      </td>
                      <td>
                        {u.is_verified && u.is_active ? (
                          <span style={{ fontSize: 11.5, fontWeight: 700, padding: '3px 9px', borderRadius: 999, whiteSpace: 'nowrap', background: u.is_available ? 'var(--green-soft)' : 'var(--surface-2)', color: u.is_available ? 'var(--green-text)' : 'var(--text-3)', border: `1px solid ${u.is_available ? 'var(--border-green)' : 'var(--border)'}` }}>
                            {u.is_available ? 'Available' : 'Unavailable'}
                          </span>
                        ) : <span style={{ color: 'var(--text-3)', fontSize: 12 }}>—</span>}
                      </td>
                      <td>
                        <button type="button" className="btn-primary" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => navigateTo('admin-user-details', { id: u.id, back: 'admin-volunteers' })}>Details</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}

        {data && data.count > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 16px', borderTop: '1px solid var(--border)' }}>
            <span style={{ fontSize: 13, color: 'var(--text-2)' }}>Showing {from} to {to} of {num(data.count)} volunteers</span>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--text-2)' }}>
              Rows per page
              <select className="input-field" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} style={{ padding: '4px 8px', width: 'auto' }}>
                {[10, 25, 50].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <Pager page={data.page} pages={data.pages} onPage={setPage} />
          </div>
        )}
      </div>

      <div style={{ marginTop: 16, display: 'flex', gap: 10, alignItems: 'flex-start', padding: '14px 16px', borderRadius: 12, background: 'var(--amber-soft)', border: '1px solid var(--border-amber)', fontSize: 12.5, color: 'var(--amber-text)' }}>
        <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 1 }} />
        <span>A volunteer with a <strong>Pending</strong> or <strong>Rejected</strong> accreditation cannot be assigned to an emergency. Open their details page to approve or reject their application.</span>
      </div>
    </AdminLayout>
  );
}