import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, UserPlus, UserMinus, Phone, Crown, ShieldCheck, Users } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import useAutoRefresh from '../../hooks/useAutoRefresh.js';
import { backInfo } from '../../utils/backTrail.js';
import AdminLayout from '../../components/admin/AdminLayout.jsx';
import AddVolunteerModal from '../../components/admin/AddVolunteerModal.jsx';
import CallButtons from '../../components/CallButtons.jsx';
import ChatPopup from '../../components/ChatPopup.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import { EmptyState, ErrorBlock, LoadingBlock, StatusChip, SeverityChip, Toast, Initials } from '../../components/admin/AdminParts.jsx';
import { Panel, Field, LocationPanel, UpdatesList, RequestStyles, fmtDateTime, PhotosPanel } from '../../components/RequestParts.jsx';

const LIVE = ['ASSIGNED', 'IN_PROGRESS'];

// One request that has a response team: who is on it, add more volunteers, call the team.
// Opened from the offers page with navigateTo('admin-assignment-details', { id: <emergency id> }).
export default function AdminAssignmentDetailsPage() {
  const { navigateTo, pageParams } = useAuth();
  const id = pageParams?.id;
  // Back goes to where this page was opened from (Assignment Management, or the offers page), not a fixed page
  const back = backInfo(pageParams, 'admin-assignments');
  const [emergency, setEmergency] = useState(null);
  const [team, setTeam] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [toast, setToast] = useState(null);
  const [chatKey, setChatKey] = useState(0);

  // silent = background refresh: no spinner, and an error keeps the data already on screen
  const load = useCallback((silent = false) => {
    let stale = false;
    if (!silent) { setLoading(true); setError(''); }
    Promise.all([api.adminEmergencyDetail(id), api.adminEmergencyOffers(id)])
      .then(([e, o]) => {
        if (stale) return;
        setEmergency(e);
        // The team = every confirmed volunteer, lead first
        setTeam((o.results || []).filter((x) => x.status === 'CONFIRMED').sort((a, b) => Number(b.is_lead) - Number(a.is_lead)));
      })
      .catch((err) => { if (!stale && !silent) setError(err.message || 'Could not load this assignment.'); })
      .finally(() => { if (!stale && !silent) setLoading(false); });
    return () => { stale = true; };
  }, [id]);
  useEffect(() => load(), [load]);
  // Live: team changes, volunteer progress and the timeline update on their own (stops once closed)
  useAutoRefresh(() => load(true), 6000, !emergency || !['RESOLVED', 'CANCELLED'].includes(emergency.status));

  const [removeTarget, setRemoveTarget] = useState(null);   // member waiting for the Yes/No answer

  const remove = async (member) => {
    setBusyId(member.id);
    try {
      await api.adminRemoveTeamMember(member.id);
      setToast({ title: 'Removed from Team', tone: 'warning', message: `${member.volunteer_name} was removed from the response team.` });
      load();
    } catch (err) {
      setToast({ title: 'Could Not Remove', tone: 'error', message: err.message || 'Something went wrong. Please try again.' });
    } finally {
      setBusyId(null);
    }
  };

  const live = emergency && LIVE.includes(emergency.status);
  const asnId = emergency ? `#ASN-${String(emergency.tracking_id).replace(/^EMG-/, '')}` : '';
  const lead = team.find((m) => m.is_lead);

  return (
    <AdminLayout active={['admin-assignments', 'admin-monitoring'].includes(back.page) ? back.page : 'admin-assignments'} title={emergency ? `Assignment ${asnId}` : 'Assignment Details'}
      subtitle="The response team for this request. Add more volunteers when one person cannot handle it alone."
      actions={(
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn-outline" onClick={() => navigateTo(back.page, back.params)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', fontSize: 13 }}>
            <ArrowLeft size={15} /> Back to {back.label}
          </button>
          <button type="button" className="btn-success" disabled={!live} title={live ? 'Add another volunteer' : 'Available once a lead volunteer is assigned'}
            onClick={() => setShowAdd(true)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', fontSize: 13 }}>
            <UserPlus size={15} /> Add Volunteer to Team
          </button>
        </div>
      )}>
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
      <RequestStyles />

      {error && <ErrorBlock message={error} onRetry={load} />}
      {!error && loading && !emergency && <LoadingBlock />}

      {!error && emergency && (
        <div className="rq-grid">
          {/* ───── Left: the emergency ───── */}
          <div className="rq-col">
            <Panel title="Emergency Information" badge={<div style={{ display: 'flex', gap: 6 }}><SeverityChip severity={emergency.severity} /><StatusChip status={emergency.status} /></div>}>
              <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--text)', marginBottom: 12 }}>{emergency.title}</div>
              <div className="rq-fields">
                <Field label="Request ID" mono>{emergency.tracking_id}</Field>
                <Field label="Category">{emergency.emergency_type_display}</Field>
                <Field label="Reported">{fmtDateTime(emergency.created_at)}</Field>
                <Field label="Reported By">{emergency.reporter_name} ({emergency.reporter_type === 'GUEST' ? 'Guest' : 'Citizen'})</Field>
                <Field label="Contact"><Phone size={12} style={{ marginRight: 4, verticalAlign: -2 }} />{emergency.reporter_phone}</Field>
                <Field label="Affected People">{emergency.affected_people_count}</Field>
              </div>
              <div style={{ marginTop: 14, fontSize: 13.5, color: 'var(--text-2)', lineHeight: 1.65, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{emergency.description}</div>
            </Panel>

            <PhotosPanel emergencyId={emergency.id} canManage />

            <LocationPanel address={emergency.address} landmark={emergency.landmark} latitude={emergency.latitude} longitude={emergency.longitude} />

            <Panel title="Activity Timeline">
              <UpdatesList history={emergency.status_history} />
            </Panel>
          </div>

          {/* ───── Right: the team ───── */}
          <div className="rq-col">
            <Panel title="Assignment Summary">
              <div className="rq-fields" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <Field label="Assignment" mono>{asnId}</Field>
                <Field label="Team Size">{team.length} volunteer{team.length === 1 ? '' : 's'}</Field>
                <Field label="Team Lead">{lead ? lead.volunteer_name : '—'}</Field>
                <Field label="Status">{emergency.status_display || emergency.status}</Field>
              </div>
            </Panel>

            <Panel title={`Assigned Response Team (${team.length})`} badge={<Users size={15} color="var(--text-3)" />}>
              {team.length === 0 ? (
                <EmptyState text="No volunteer is assigned yet. Confirm a volunteer's offer first." />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {team.map((m) => (
                    <div key={m.id} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 12, padding: '12px 14px' }}>
                      <Initials name={m.volunteer_name} size={38} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                          <b style={{ fontSize: 14, color: 'var(--text)' }}>{m.volunteer_name}</b>
                          {m.is_lead && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10, fontWeight: 800, textTransform: 'uppercase', padding: '2px 8px', borderRadius: 999, background: 'var(--navy)', color: '#fff' }}>
                              <Crown size={10} /> Lead
                            </span>
                          )}
                          {m.team_role && (
                            <span style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', padding: '2px 8px', borderRadius: 999, background: 'var(--teal-soft)', color: 'var(--teal-text)', border: '1px solid var(--border-teal)' }}>{m.team_role}</span>
                          )}
                        </div>
                        {m.volunteer_skills && <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 4 }}>{m.volunteer_skills}</div>}
                        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 12, color: 'var(--text-3)', marginTop: 4 }}>
                          {m.volunteer_phone && <a href={`tel:${m.volunteer_phone}`} className="font-mono" style={{ color: 'var(--royal-text)', textDecoration: 'none' }}>{m.volunteer_phone}</a>}
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <ShieldCheck size={12} /> {m.added_by_admin ? 'Added by admin' : 'Offered to help'}
                          </span>
                        </div>
                      </div>
                      {!m.is_lead && (
                        <button type="button" className="btn-outline" disabled={busyId === m.id} onClick={() => setRemoveTarget(m)} title="Remove from team"
                          style={{ padding: '6px 9px', borderRadius: 8, fontSize: 12, color: 'var(--red-text)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <UserMinus size={13} /> Remove
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
              <button type="button" className="btn-outline" disabled={!live} onClick={() => setShowAdd(true)}
                style={{ width: '100%', marginTop: 12, padding: '10px 12px', borderRadius: 8, fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <UserPlus size={15} /> Add Volunteer to Team
              </button>
            </Panel>

            <Panel title="Team Call">
              <CallButtons emergencyId={emergency.id} enabled={live && team.length > 0}
                onChat={() => setChatKey((k) => k + 1)}
                back="admin-assignment-details" backParams={{ id: emergency.id, from: pageParams?.from }} />
              <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 10 }}>The reporter and every team member join the same private room.</div>
            </Panel>
          </div>
        </div>
      )}

      {/* Yes / No before a volunteer is taken off the team */}
      {removeTarget && (
        <ConfirmDialog tone="danger" title="Remove from the response team?"
          message={`${removeTarget.volunteer_name} will no longer be part of this response and will lose access to the chat and call.`}
          confirmLabel="Yes, remove" cancelLabel="No"
          onConfirm={async () => { const m = removeTarget; setRemoveTarget(null); await remove(m); }}
          onClose={() => setRemoveTarget(null)} />
      )}

      {showAdd && emergency && (
        <AddVolunteerModal emergency={emergency}
          onClose={() => setShowAdd(false)}
          onAdded={(member) => {
            setShowAdd(false);
            setToast({ title: 'Volunteer Added', tone: 'success', message: `${member.volunteer_name} joined the response team as ${member.team_role}.` });
            load();
          }} />
      )}

      {/* Chat bubble with the reporter and the whole response team */}
      {emergency && team.length > 0 && <ChatPopup emergencyId={emergency.id} title="Request chat" openKey={chatKey} />}
    </AdminLayout>
  );
}
