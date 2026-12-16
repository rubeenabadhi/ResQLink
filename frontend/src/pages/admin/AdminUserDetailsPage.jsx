import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Ban, ShieldCheck, UserCheck, UserX, Mail, Phone, MapPin, CalendarDays, Clock, BadgeCheck, AlertOctagon, PhoneCall } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import AdminLayout from '../../components/admin/AdminLayout.jsx';
import BlockUserModal from '../../components/admin/BlockUserModal.jsx';
import RejectVolunteerModal from '../../components/admin/RejectVolunteerModal.jsx';
import {
  AccountChip, AdminCard, EmptyState, ErrorBlock, Initials, LoadingBlock, RoleChip, StatusChip, Toast, fmtDate, timeAgo,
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

            <AdminCard title="Emergency Reports" hint="Reports submitted from this account"
              action={<span style={{ fontSize: 12, color: 'var(--text-3)' }}>{u.reports.count} total · {u.reports.active} active</span>}>
              {u.reports.recent.length === 0 ? <EmptyState text="This user has not reported any emergency." /> : (
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
                  {u.reports.recent.map((r) => (
                    <li key={r.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', paddingBottom: 10, borderBottom: '1px solid var(--border)' }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.title}</div>
                        <div className="font-mono" style={{ fontSize: 11.5, color: 'var(--text-3)' }}>{r.tracking_id} · {r.emergency_type_display} · {timeAgo(r.created_at)}</div>
                      </div>
                      <StatusChip status={r.status} />
                    </li>
                  ))}
                </ul>
              )}
            </AdminCard>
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