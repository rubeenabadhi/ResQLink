import React, { useCallback, useEffect, useRef, useState } from 'react';
import usePersistedState from '../../hooks/usePersistedState.js';
import { Search, Users, UserCheck, ShieldOff, ShieldCheck, FilterX, Info } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import AdminLayout from '../../components/admin/AdminLayout.jsx';
import BlockUserModal from '../../components/admin/BlockUserModal.jsx';
import {
  AccountChip, AdminCard, AdminStat, EmptyState, ErrorBlock, Initials, LoadingBlock, Pager, RoleChip, Segmented, Toast, fmtDate, num,
} from '../../components/admin/AdminParts.jsx';

const ROLES = [{ key: '', label: 'All Roles', count: 'total' }, { key: 'CITIZEN', label: 'Citizens', count: 'citizens' }, { key: 'VOLUNTEER', label: 'Volunteers', count: 'volunteers' }];
const STATUSES = [{ value: '', label: 'All Statuses' }, { value: 'active', label: 'Active' }, { value: 'blocked', label: 'Blocked' }, { value: 'pending', label: 'Pending approval' }];

// Wait until the admin stops typing before asking the server (fewer requests)
function useDebounced(value, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

export default function AdminUsersPage() {
  const { navigateTo, pageParams, user: me } = useAuth();
  // The dashboard can open this page already filtered (e.g. { status: 'pending' })
  // Filters, search and page are remembered, so Back from a Details page returns to the same list view
  const [role, setRole] = usePersistedState('users.role', '');
  const [status, setStatus] = usePersistedState('users.status', '');
  const [search, setSearch] = usePersistedState('users.search', '');
  const [pageSize, setPageSize] = usePersistedState('users.pageSize', 10);
  const [page, setPage] = usePersistedState('users.page', 1);
  // A dashboard shortcut ({ status: 'pending' }) overrides the remembered status
  useEffect(() => { if (pageParams?.status === 'pending') setStatus('pending'); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);     // { user, mode: 'block' | 'unblock' }
  const [toast, setToast] = useState(null);
  const q = useDebounced(search.trim());

  // Any filter change goes back to page 1 (compared by value so the restored page survives the first render)
  const filterSig = JSON.stringify([role, status, q, pageSize]);
  const prevSig = useRef(filterSig);
  useEffect(() => { if (prevSig.current !== filterSig) { prevSig.current = filterSig; setPage(1); } }, [filterSig]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(() => {
    let stale = false;   // ignore the answer of an old request if a newer one was sent
    setLoading(true);
    setError('');
    api.adminUsers({ role, status, q, page, page_size: pageSize, ordering: '-created_at' })
      .then((res) => { if (!stale) setData(res); })
      .catch((e) => { if (!stale) setError(e.message || 'Could not load users.'); })
      .finally(() => { if (!stale) setLoading(false); });
    return () => { stale = true; };
  }, [role, status, q, page, pageSize]);
  useEffect(() => load(), [load]);

  const s = data?.summary;
  const filtered = Boolean(role || status || q);
  const clear = () => { setRole(''); setStatus(''); setSearch(''); };
  const from = data && data.count ? (data.page - 1) * data.page_size + 1 : 0;
  const to = data ? Math.min(data.page * data.page_size, data.count) : 0;

  const finished = (mode) => {
    setModal(null);
    setToast({ title: 'Status Updated', tone: mode === 'block' ? 'warning' : 'success', message: mode === 'block' ? 'The account has been blocked.' : 'The account has been unblocked.' });
    load();
  };

  return (
    <AdminLayout active="admin-users" title="User Management"
      subtitle="Directory of registered Citizens and Volunteers on the ResQLink network.">
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}

      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', marginBottom: 18 }}>
        <AdminStat tone="blue" icon={<Users size={17} />} label="Total Users" value={s ? num(s.total) : '…'}
          hint={s ? `${num(s.citizens)} citizens · ${num(s.volunteers)} volunteers` : ''} />
        <AdminStat tone="green" icon={<UserCheck size={17} />} label="Active Users" value={s ? num(s.active) : '…'}
          hint={s && s.total ? `${((s.active * 100) / s.total).toFixed(1)}% of all accounts` : ''} />
        <AdminStat tone="red" icon={<ShieldOff size={17} />} label="Blocked Users" tag="Access suspended" value={s ? num(s.blocked) : '…'}
          hint={s?.pending ? `${num(s.pending)} volunteers waiting for approval` : 'Reason saved for every block'} />
      </div>

      <AdminCard style={{ padding: 0 }}>
        <div style={{ padding: 16, display: 'grid', gap: 12, borderBottom: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: '1 1 280px' }}>
              <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }} />
              <input className="input-field" type="search" value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, email, username or phone number" aria-label="Search users"
                style={{ width: '100%', paddingLeft: 36, boxSizing: 'border-box' }} />
            </div>
            <button type="button" className="btn-outline" onClick={clear} disabled={!filtered} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <FilterX size={15} /> Clear Filters
            </button>
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Segmented label="Role" value={role} onChange={setRole}
              options={ROLES.map((r) => ({ value: r.key, label: r.label, count: s?.[r.count] }))} />
            <Segmented label="Status" value={status} onChange={setStatus} options={STATUSES} />
          </div>
        </div>

        {error && <div style={{ padding: 16 }}><ErrorBlock message={error} onRetry={load} /></div>}
        {!error && !data && loading && <LoadingBlock />}
        {data && !error && (data.results.length === 0 ? (
          <EmptyState icon={Users} text={q ? `No user matches “${q}”.` : 'No users in this list.'} />
        ) : (
          <div style={{ overflowX: 'auto', opacity: loading ? 0.6 : 1, transition: 'opacity .15s' }}>
            <table className="table">
              <thead><tr><th>User ID</th><th>Name</th><th>Email address</th><th>Role</th><th>Account status</th><th>Availability</th><th>Registered</th><th>Actions</th></tr></thead>
              <tbody>
                {data.results.map((u) => {
                  const blocked = !u.is_active;
                  const protectedRow = u.role === 'ADMIN' || String(me?.id) === String(u.id);   // the server refuses these too
                  return (
                    <tr key={u.id} style={blocked ? { background: 'var(--red-soft)' } : undefined}>
                      <td className="font-mono" style={{ fontSize: 11.5, fontWeight: 700, whiteSpace: 'nowrap', color: blocked ? 'var(--red-text)' : 'var(--text-2)' }}>{u.display_id}</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 150 }}>
                          <Initials name={u.full_name} size={34} />
                          <div>
                            <div style={{ fontWeight: 800, color: 'var(--text)' }}>{u.full_name}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-3)' }}>@{u.username}</div>
                          </div>
                        </div>
                      </td>
                      <td style={{ color: 'var(--text-2)', textDecoration: blocked ? 'line-through' : 'none', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={u.email}>{u.email}</td>
                      <td><RoleChip role={u.role} label={u.role_display} /></td>
                      <td><AccountChip user={u} /></td>
                      <td>
                        {u.role === 'VOLUNTEER' ? (
                          <span style={{ fontSize: 11.5, fontWeight: 700, padding: '3px 9px', borderRadius: 999, whiteSpace: 'nowrap', background: u.is_available ? 'var(--green-soft)' : 'var(--surface-2)', color: u.is_available ? 'var(--green-text)' : 'var(--text-3)', border: `1px solid ${u.is_available ? 'var(--border-green)' : 'var(--border)'}` }}>
                            {u.is_available ? 'Available' : 'Unavailable'}
                          </span>
                        ) : <span style={{ color: 'var(--text-3)', fontSize: 12 }}>—</span>}
                      </td>
                      <td style={{ whiteSpace: 'nowrap', color: 'var(--text-2)' }}>{fmtDate(u.created_at)}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <button type="button" className="btn-primary" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => navigateTo('admin-user-details', { id: u.id, back: 'admin-users' })}>Details</button>
                          {!protectedRow && (blocked ? (
                            <button type="button" className="btn-teal" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => setModal({ user: u, mode: 'unblock' })}>Unblock</button>
                          ) : (
                            <button type="button" className="btn-danger" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => setModal({ user: u, mode: 'block' })}>Block</button>
                          ))}
                        </div>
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
            <span style={{ fontSize: 13, color: 'var(--text-2)' }}>Showing {from} to {to} of {num(data.count)} users</span>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--text-2)' }}>
              Rows per page
              <select className="input-field" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} style={{ padding: '4px 8px', width: 'auto' }}>
                {[10, 25, 50].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <Pager page={data.page} pages={data.pages} onPage={setPage} />
          </div>
        )}
      </AdminCard>

      <div style={{ display: 'flex', gap: 10, marginTop: 16, padding: '12px 16px', borderRadius: 12, background: 'var(--royal-soft)', border: '1px solid var(--border-primary)', fontSize: 12.5, color: 'var(--text-2)' }}>
        <ShieldCheck size={16} style={{ color: 'var(--royal-text)', flexShrink: 0, marginTop: 1 }} />
        <span><b style={{ color: 'var(--text)' }}>Notice:</b> blocking an account ends its login immediately and stops new emergency reports. Earlier reports and their history stay in the system.</span>
      </div>

      {modal && <BlockUserModal user={modal.user} mode={modal.mode} onClose={() => setModal(null)} onDone={() => finished(modal.mode)} />}
    </AdminLayout>
  );
}