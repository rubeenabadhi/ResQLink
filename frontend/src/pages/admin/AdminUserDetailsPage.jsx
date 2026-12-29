import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Ban, ShieldCheck, UserCheck, UserX, Mail, Phone, MapPin, CalendarDays, Clock, BadgeCheck, AlertOctagon, PhoneCall, Eye } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { withBack } from '../../utils/backTrail.js';
import AdminLayout from '../../components/admin/AdminLayout.jsx';
import BlockUserModal from '../../components/admin/BlockUserModal.jsx';
import RejectVolunteerModal from '../../components/admin/RejectVolunteerModal.jsx';
import {
  AccountChip, AdminCard, EmptyState, ErrorBlock, Initials, LoadingBlock, Pager, RoleChip, Segmented, StatusChip, Toast, fmtDate, timeAgo,
} from '../../components/admin/AdminParts.jsx';
import { fmtDateTime } from '../../components/RequestParts.jsx';

// One icon + label + value row. Rows with no value are skipped, so empty fields never clutter the page.
function Row({ icon: Icon, label, value }) {
  if (value === null || value === undefined || value === '') return null;
  return (
    <div style={{ display: 'flex', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
      {Icon && <Icon size={16} style={{ color: 'var(--text-3)', marginTop: 2, flexShrink: 0 }} />}
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.06em', color: 'var(--text-3)', textTransform: 'uppercase' }}>{label}</div>
        <div style={{ fontSize: 13.5, color: 'var(--text)', wordBreak: 'break-word' }}>{value}</div>
      </div>
    </div>
  );
}

// One emergency row, shared by the citizen "Emergency Reports" card and the volunteer "Assignments" card.
// `badge` is the little "Lead" tag shown only on an assignment where this volunteer led the team.
function EmergencyRow({ r, badge, onView }) {
  return (
    <li style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', paddingBottom: 10, borderBottom: '1px solid var(--border)', minWidth: 0 }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{r.title}</span>
          {badge}
        </div>
        <div className="font-mono" style={{ fontSize: 11.5, color: 'var(--text-3)' }}>{r.tracking_id} · {r.emergency_type_display} · {timeAgo(r.created_at)}</div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
        <StatusChip status={r.status} />
        <button type="button" title="View request details" onClick={onView}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 28, height: 28, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-2)', cursor: 'pointer', flexShrink: 0 }}>
          <Eye size={14} />
        </button>
      </div>
    </li>
  );
}

const ASSIGNMENT_FILTERS = [
  { value: '', label: 'All' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'COMPLETED', label: 'Completed' },
];

// Replaces "Emergency Reports" for a VOLUNTEER account: what this volunteer has actually been
// assigned to, not reports they filed themselves (that is a citizen thing). Starts from the first
// page the page's own load() already fetched (`initial`), and only calls the server again once the
// admin asks for another page or switches the Active/Completed filter — a small in-card pager
// instead of a separate page, since a busy volunteer's full list can get long.
function AssignmentsCard({ userId, initial, backPage, pageParams, navigateTo }) {
  const [data, setData] = useState(initial);
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (page === 1 && statusFilter === '') { setData(initial); return undefined; }   // already have this one
    let dead = false;
    setLoading(true);
    api.adminUserAssignments(userId, { status: statusFilter, page })
      .then((d) => { if (!dead) setData(d); })
      .finally(() => { if (!dead) setLoading(false); });
    return () => { dead = true; };
  }, [userId, statusFilter, page, initial]);

  const counts = data.counts || { total: 0, active: 0, completed: 0 };

  return (
    <AdminCard title="Assignments" hint="Emergencies this volunteer has responded to"
      action={<span style={{ fontSize: 12, color: 'var(--text-3)' }}>{counts.total} total · {counts.active} active · {counts.completed} completed</span>}>
      <div style={{ marginBottom: 12 }}>
        <Segmented label="Filter assignments" value={statusFilter}
          onChange={(v) => { setStatusFilter(v); setPage(1); }}
          options={ASSIGNMENT_FILTERS.map((f) => ({ ...f, count: f.value === '' ? counts.total : f.value === 'ACTIVE' ? counts.active : counts.completed }))} />
      </div>
      {data.results.length === 0 ? (
        <EmptyState text="This volunteer has not been assigned to any emergency yet." />
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10, opacity: loading ? 0.6 : 1, transition: 'opacity .15s' }}>
          {data.results.map((r) => (
            <EmergencyRow key={r.id} r={r}
              badge={r.is_lead && (
                <span style={{ fontSize: 9.5, fontWeight: 800, letterSpacing: '.05em', textTransform: 'uppercase', padding: '2px 7px', borderRadius: 999, background: 'var(--navy)', color: '#fff', flexShrink: 0 }}>Lead</span>
              )}
              onView={() => navigateTo('admin-emergency-offers', withBack(backPage, pageParams, { id: r.id }))} />
          ))}
        </ul>
      )}
      {data.pages > 1 && (
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 14 }}>
          <Pager page={data.page} pages={data.pages} onPage={setPage} />
        </div>
      )}
    </AdminCard>
  );
}

export default function AdminUserDetailsPage() {
  const { navigateTo, pageParams, user: me } = useAuth();
  const id = pageParams?.id;
  // Where the admin came from: Volunteer Management or User Management (default)
  const backPage = pageParams?.back === 'admin-volunteers' ? 'admin-volunteers' : 'admin-users';
  const backLabel = backPage === 'admin-volunteers' ? 'Back to Volunteer Management' : 'Back to User Management';
  const [u, setU] = useState(null);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null);       // null | 'block' | 'unblock' | 'reject'
  const [approving, setApproving] = useState(false);
  const [toast, setToast] = useState(null);

  const load = useCallback(() => {
    setError('');
    api.adminUser(id).then(setU).catch((e) => setError(e.message || 'Could not load this user.'));
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const approve = async () => {
    setApproving(true);
    try {
      await api.adminVerifyVolunteer(u.id);
      setToast({ title: 'Volunteer Approved', tone: 'success', message: 'The volunteer can now be assigned to emergencies.' });
      load();
    } catch (e) {
      setToast({ title: 'Could not approve', tone: 'error', message: e.message || 'Please try again.' });
    } finally {
      setApproving(false);
    }
  };

  const isAdminAccount = u?.role === 'ADMIN';
  const isSelf = u && me && String(me.id) === String(u.id);
  const canModerate = u && !isAdminAccount && !isSelf;      // the server enforces the same rule
  const pending = u && u.role === 'VOLUNTEER' && !u.is_verified && u.is_active;
  const rejected = u && u.role === 'VOLUNTEER' && !u.is_verified && !u.is_active;
  const address = u ? [u.address, u.city, u.district, u.state, u.pincode].filter(Boolean).join(', ') : '';
  const skills = u?.skills ? String(u.skills).split(/[,;\n]/).map((x) => x.trim()).filter(Boolean) : [];

  const actions = u && canModerate && (
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
      {pending && (
        <>
          <button type="button" className="btn-success" onClick={approve} disabled={approving} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><UserCheck size={16} /> {approving ? 'Approving…' : 'Approve Volunteer'}</button>
          <button type="button" className="btn-outline" onClick={() => setModal('reject')} disabled={approving} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--red-text)', borderColor: 'var(--border-red)' }}><UserX size={16} /> Reject Application</button>
        </>
      )}
      {u.is_active
        ? <button type="button" className="btn-danger" onClick={() => setModal('block')} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Ban size={16} /> Block User</button>
        : <button type="button" className="btn-teal" onClick={() => setModal('unblock')} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><ShieldCheck size={16} /> Unblock User</button>}
    </div>
  );

  return (
    <AdminLayout active={backPage} title="User Details" actions={actions}>
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
      <button type="button" onClick={() => navigateTo(backPage)}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', color: 'var(--text-2)', fontSize: 13, fontWeight: 700, cursor: 'pointer', margin: '-8px 0 14px' }}>
        <ArrowLeft size={15} /> {backLabel}
      </button>

      {error && <ErrorBlock message={error} onRetry={load} />}
      {!error && !u && <LoadingBlock />}

      {u && (
        <div style={{ display: 'grid', gap: 18, gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', alignItems: 'start' }}>
          {/* Left: who this is */}
          <section style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden', boxShadow: 'var(--shadow-sm)' }}>
            <div style={{ background: 'var(--navy)', color: '#fff', padding: '22px 20px', textAlign: 'center' }}>
              <div style={{ display: 'flex', justifyContent: 'center' }}><Initials name={u.full_name} size={72} ring /></div>
              <h2 style={{ margin: '12px 0 2px', fontSize: 20, fontWeight: 800 }}>{u.full_name}</h2>
              <div style={{ fontSize: 12.5, opacity: 0.8 }}>{u.role_display}{u.role === 'VOLUNTEER' && u.is_verified ? ' (Verified)' : ''} · @{u.username}</div>
              <div className="font-mono" style={{ fontSize: 11, opacity: 0.7, marginTop: 6 }}>{u.display_id}</div>
              <div style={{ display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap', marginTop: 12 }}>
                <RoleChip role={u.role} label={u.role_display} /><AccountChip user={u} />
              </div>
            </div>
            <div style={{ padding: '6px 20px 14px' }}>
              <Row icon={Mail} label="Email" value={u.email ? `${u.email} · ${u.is_email_verified ? 'verified' : 'not verified'}` : ''} />
              <Row icon={Phone} label="Phone" value={u.phone_number} />
              <Row icon={PhoneCall} label="Emergency contact" value={[u.emergency_contact_name, u.emergency_contact_phone].filter(Boolean).join(' · ')} />
              <Row icon={MapPin} label="Address" value={address} />
              <Row icon={CalendarDays} label="Date of birth" value={u.date_of_birth ? fmtDate(u.date_of_birth) : ''} />
              <Row icon={BadgeCheck} label="Registered" value={fmtDateTime(u.created_at)} />
              <Row icon={Clock} label="Last login" value={u.last_login ? `${fmtDateTime(u.last_login)} (${timeAgo(u.last_login)})` : 'Never logged in'} />
            </div>
            {!canModerate && (
              <p style={{ margin: 0, padding: '0 20px 16px', fontSize: 12.5, color: 'var(--text-3)' }}>
                {isSelf ? 'This is your own account.' : 'Administrator accounts cannot be blocked from this panel.'}
              </p>
            )}
          </section>

          {/* Right: state, volunteer profile, reports */}
          <div style={{ display: 'grid', gap: 18, minWidth: 0 }}>
            {!u.is_active && (
              <div role="alert" style={{ background: 'var(--red-soft)', border: '1px solid var(--border-red)', borderRadius: 12, padding: '14px 16px', display: 'flex', gap: 12 }}>
                <AlertOctagon size={20} style={{ color: 'var(--red-text)', flexShrink: 0, marginTop: 2 }} />
                <div style={{ fontSize: 14, color: 'var(--text)' }}>
                  <div style={{ fontWeight: 800, color: 'var(--red-text)', marginBottom: 2 }}>{rejected ? 'Volunteer Accreditation Rejected' : 'This account is blocked'}</div>
                  <div>{u.block_reason || 'No reason was recorded.'}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 4 }}>
                    {u.blocked_by_username ? `By ${u.blocked_by_username}` : 'By an administrator'}{u.blocked_at ? ` · ${fmtDateTime(u.blocked_at)}` : ''}
                  </div>
                </div>
              </div>
            )}

            {u.role === 'VOLUNTEER' && (
              <AdminCard title="Volunteer Credentials" hint="What the volunteer told us at sign-up">
                <Row label="Approval" value={u.is_verified ? 'Approved by an administrator' : rejected ? 'Rejected — see reason above' : 'Waiting for approval'} />
                <Row label="Availability" value={u.is_available ? 'Available for assignments' : 'Not available right now'} />
                {skills.length > 0 && (
                  <div style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                    <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.06em', color: 'var(--text-3)', textTransform: 'uppercase', marginBottom: 6 }}>Skills</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {skills.map((x) => <span key={x} style={{ fontSize: 12, fontWeight: 600, padding: '4px 10px', borderRadius: 8, background: 'var(--teal-soft)', color: 'var(--teal-text)', border: '1px solid var(--border-teal)' }}>{x}</span>)}
                    </div>
                  </div>
                )}
                <Row label="Vehicle" value={u.vehicle_type} />
                <Row label="Experience" value={u.experience_notes} />
              </AdminCard>
            )}

            {u.role === 'VOLUNTEER' ? (
              <AssignmentsCard userId={u.id} initial={u.assignments} backPage={backPage} pageParams={pageParams} navigateTo={navigateTo} />
            ) : (
              <AdminCard title="Emergency Reports" hint="Reports submitted from this account"
                action={<span style={{ fontSize: 12, color: 'var(--text-3)' }}>{u.reports.count} total · {u.reports.active} active</span>}>
                {u.reports.recent.length === 0 ? <EmptyState text="This user has not reported any emergency." /> : (
                  <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
                    {u.reports.recent.map((r) => (
                      <EmergencyRow key={r.id} r={r}
                        onView={() => navigateTo('admin-emergency-offers', withBack(backPage, pageParams, { id: r.id }))} />
                    ))}
                  </ul>
                )}
              </AdminCard>
            )}
          </div>
        </div>
      )}

      {(modal === 'block' || modal === 'unblock') && u && (
        <BlockUserModal user={u} mode={modal} onClose={() => setModal(null)}
          onDone={() => { const m = modal; setModal(null); setToast({ title: 'Status Updated', tone: m === 'block' ? 'warning' : 'success', message: m === 'block' ? 'The account has been blocked.' : 'The account has been unblocked.' }); load(); }} />
      )}
      {modal === 'reject' && u && (
        <RejectVolunteerModal user={u} onClose={() => setModal(null)}
          onDone={() => { setModal(null); setToast({ title: 'Application Rejected', tone: 'warning', message: 'The volunteer has been notified by the account status; they can be re-approved later if resolved.' }); load(); }} />
      )}
    </AdminLayout>
  );
}