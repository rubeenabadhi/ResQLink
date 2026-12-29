import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, XCircle, Phone, Wrench, Truck, ShieldCheck, Star, Trash2, Hourglass } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import useAutoRefresh from '../../hooks/useAutoRefresh.js';
import { backInfo, withBack } from '../../utils/backTrail.js';
import AdminLayout from '../../components/admin/AdminLayout.jsx';
import CallButtons from '../../components/CallButtons.jsx';
import ChatPopup from '../../components/ChatPopup.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import { EmptyState, ErrorBlock, LoadingBlock, StatusChip, SeverityChip, Toast } from '../../components/admin/AdminParts.jsx';
import { Panel, Field, LocationPanel, UpdatesList, RequestStyles, fmtDateTime, PhotosPanel } from '../../components/RequestParts.jsx';

// Admin's second step after "View Offers" on the Emergency Management list: see every volunteer
// who has offered to help with this one emergency, and confirm exactly one (which auto-declines
// the rest and assigns the emergency) or decline individual offers while leaving it open.
export default function AdminEmergencyOffersPage() {
  const { navigateTo, pageParams } = useAuth();
  const id = pageParams?.id;
  // Back goes to the page this one was opened from (Live Monitoring, Assignment Management ...), not always Emergency Management
  const back = backInfo(pageParams, 'admin-emergencies');
  const [emergency, setEmergency] = useState(null);
  const [offers, setOffers] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [toast, setToast] = useState(null);
  const [action, setAction] = useState(null);   // status change waiting for the Yes / No answer: 'VERIFIED' | 'RESOLVED' | 'CANCELLED'
  const [chatKey, setChatKey] = useState(0);

  // silent = background refresh: no spinner, and an error keeps the data already on screen
  const load = useCallback((silent = false) => {
    let stale = false;
    if (!silent) { setLoading(true); setError(''); }
    Promise.all([api.adminEmergencyDetail(id), api.adminEmergencyOffers(id)])
      .then(([e, o]) => { if (!stale) { setEmergency(e); setOffers(o.results || []); } })
      .catch((err) => { if (!stale && !silent) setError(err.message || 'Could not load this emergency request.'); })
      .finally(() => { if (!stale && !silent) setLoading(false); });
    return () => { stale = true; };
  }, [id]);
  useEffect(() => load(), [load]);
  // Live: new offers, volunteer progress and the reporter's feedback show up without a reload (stops once closed)
  useAutoRefresh(() => load(true), 30000, !emergency || !['RESOLVED', 'CANCELLED'].includes(emergency.status));

  // Status actions the coordinator can take on the whole request
  const ACTIONS = {
    VERIFIED: { title: 'Verify this request?', message: 'This confirms the report is genuine. Volunteers can then be assigned.', yes: 'Yes, verify', tone: 'primary', done: 'The request is now verified.' },
    RESOLVED: { title: 'Sign off and resolve?', message: 'This closes the request as resolved. The reporter will be able to rate the response.', yes: 'Yes, resolve', tone: 'primary', reason: 'Sign-off note', done: 'The request is resolved.' },
    CANCELLED: { title: 'Cancel this request?', message: 'The request is closed for everyone: the reporter, the volunteers and the chat become read-only.', yes: 'Yes, cancel request', tone: 'danger', reason: 'Reason for cancelling', reasonRequired: true, done: 'The request was cancelled.' },
  };
  const applyAction = async (notes) => {
    await api.adminSetStatus(emergency.id, action, notes);
    setToast({ title: 'Updated', tone: 'success', message: ACTIONS[action].done });
    setAction(null);
    load();
  };

  const confirm = async (offer) => {
    setBusyId(offer.id);
    try {
      await api.adminConfirmOffer(offer.id);
      setToast({ title: 'Volunteer Assigned', tone: 'success', message: `${offer.volunteer_name} has been confirmed for this emergency. Every other pending offer was automatically declined.` });
      load();
    } catch (err) {
      setToast({ title: 'Could Not Confirm', tone: 'error', message: err.message || 'Something went wrong. Please try again.' });
    } finally {
      setBusyId(null);
    }
  };

  const [declineTarget, setDeclineTarget] = useState(null);   // offer waiting for the Yes/No answer

  const decline = async (offer) => {
    setBusyId(offer.id);
    try {
      await api.adminDeclineOffer(offer.id);
      setToast({ title: 'Offer Declined', tone: 'warning', message: `${offer.volunteer_name}'s offer was declined. This request stays open for other volunteers.` });
      load();
    } catch (err) {
      setToast({ title: 'Could Not Decline', tone: 'error', message: err.message || 'Something went wrong. Please try again.' });
    } finally {
      setBusyId(null);
    }
  };

  const pending = (offers || []).filter((o) => o.status === 'PENDING');
  const decided = (offers || []).filter((o) => o.status !== 'PENDING');
  const alreadyAssigned = emergency && ['ASSIGNED', 'IN_PROGRESS', 'RESOLVED'].includes(emergency.status);

  return (
    <AdminLayout active={['admin-assignments', 'admin-monitoring'].includes(back.page) ? back.page : 'admin-emergencies'} title="Available Volunteers"
      subtitle="Review who has offered to help, and confirm or decline each one."
      actions={<button type="button" className="btn-outline" onClick={() => navigateTo(back.page, back.params)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', fontSize: 13 }}><ArrowLeft size={15} /> Back to {back.label}</button>}>
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
      <RequestStyles />

      {error && <ErrorBlock message={error} onRetry={load} />}
      {!error && loading && <LoadingBlock />}

      {!error && !loading && emergency && (
        <div className="rq-grid">
          <div className="rq-col">
            <Panel title={emergency.title} badge={<div style={{ display: 'flex', gap: 6 }}><SeverityChip severity={emergency.severity} /><StatusChip status={emergency.status} /></div>}>
              <div className="rq-fields">
                <Field label="Tracking ID" mono>{emergency.tracking_id}</Field>
                <Field label="Reported">{fmtDateTime(emergency.created_at)}</Field>
                <Field label="Reported By">{emergency.reporter_name} ({emergency.reporter_type === 'GUEST' ? 'Guest' : 'Citizen'})</Field>
                <Field label="Contact"><Phone size={12} style={{ marginRight: 4, verticalAlign: -2 }} />{emergency.reporter_phone}</Field>
                <Field label="Affected People">{emergency.affected_people_count}</Field>
                <Field label="Category">{emergency.emergency_type_display}</Field>
              </div>
              <div style={{ marginTop: 12, fontSize: 13.5, color: 'var(--text-2)', lineHeight: 1.6 }}>{emergency.description}</div>
            </Panel>

            <PhotosPanel emergencyId={emergency.id} canManage />

            <LocationPanel address={emergency.address} landmark={emergency.landmark} latitude={emergency.latitude} longitude={emergency.longitude} />

            <Panel title="Status Timeline">
              <UpdatesList history={emergency.status_history} />
            </Panel>
          </div>

          <div className="rq-col">
            {/* Request actions: verify, sign off, cancel */}
            <Panel title="Request Actions">
              {emergency.completion_requested_at && emergency.status === 'IN_PROGRESS' && (
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, padding: '10px 12px', borderRadius: 10, fontSize: 13, fontWeight: 700,
                  background: 'var(--amber-soft)', color: 'var(--amber-text)', border: '1px solid var(--border-amber)' }}>
                  <Hourglass size={15} /> The volunteer marked the task completed. Review the timeline and sign it off.
                </div>
              )}
              {['RESOLVED', 'CANCELLED'].includes(emergency.status) ? (
                <div style={{ fontSize: 13, color: 'var(--text-2)' }}>This request is {emergency.status === 'RESOLVED' ? 'resolved' : 'cancelled'}. No further action is needed.</div>
              ) : (
                <div style={{ display: 'grid', gap: 8 }}>
                  {emergency.status === 'REPORTED' && (
                    <button type="button" className="btn-primary" onClick={() => setAction('VERIFIED')} style={{ padding: '10px 12px', borderRadius: 8, fontSize: 13, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                      <ShieldCheck size={15} /> Verify request
                    </button>
                  )}
                  {['ASSIGNED', 'IN_PROGRESS'].includes(emergency.status) && (
                    <button type="button" className="btn-success" onClick={() => setAction('RESOLVED')} style={{ padding: '10px 12px', borderRadius: 8, fontSize: 13, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                      <CheckCircle2 size={15} /> Sign off &amp; resolve
                    </button>
                  )}
                  <button type="button" className="btn-danger" onClick={() => setAction('CANCELLED')} style={{ padding: '10px 12px', borderRadius: 8, fontSize: 13, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                    <XCircle size={15} /> Cancel request
                  </button>
                </div>
              )}
              {emergency.feedback && (
                <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)', fontSize: 13, color: 'var(--text-2)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 800, color: 'var(--text)' }}>
                    <Star size={15} fill="#f59e0b" color="#f59e0b" /> Reporter feedback: {emergency.feedback.rating}/5
                  </div>
                  {emergency.feedback.comment && <div style={{ marginTop: 4 }}>&ldquo;{emergency.feedback.comment}&rdquo;</div>}
                </div>
              )}
              {emergency.is_deleted && (
                <div style={{ marginTop: 12, display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, color: 'var(--text-3)' }}>
                  <Trash2 size={13} /> The reporter deleted this request from their history. The record is kept.
                </div>
              )}
            </Panel>

            {/* Admin can join the call once a volunteer is confirmed */}
            {decided.some((o) => o.status === 'CONFIRMED') && (
              <Panel title="Response Team">
                <button type="button" className="btn-outline" onClick={() => navigateTo('admin-assignment-details', withBack('admin-emergency-offers', pageParams, { id: emergency.id }))}
                  style={{ width: '100%', marginBottom: 10, padding: '10px 12px', borderRadius: 8, fontSize: 13 }}>
                  Manage Response Team / Add Volunteers
                </button>
                <CallButtons emergencyId={emergency.id} enabled={['ASSIGNED', 'IN_PROGRESS'].includes(emergency.status)}
                  onChat={() => setChatKey((k) => k + 1)}
                  back="admin-emergency-offers" backParams={{ id: emergency.id, from: pageParams?.from }} />
              </Panel>
            )}

            <Panel title={`Pending Offers (${pending.length})`}>
              {alreadyAssigned && pending.length === 0 && decided.some((o) => o.status === 'CONFIRMED') ? (
                <div style={{ fontSize: 13, color: 'var(--text-2)' }}>A volunteer has already been assigned to this emergency.</div>
              ) : pending.length === 0 ? (
                <EmptyState text="No volunteer has offered to help with this request yet." />
              ) : (
                <div style={{ display: 'grid', gap: 10 }}>
                  {pending.map((o) => (
                    <div key={o.id} style={{ padding: 14, borderRadius: 12, background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
                      <div style={{ fontWeight: 800, fontSize: 14.5, color: 'var(--text)' }}>{o.volunteer_name}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-3)', margin: '4px 0 8px', display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                        <span><Phone size={11} style={{ verticalAlign: -1, marginRight: 3 }} />{o.volunteer_phone || 'Not given'}</span>
                        {o.volunteer_skills && <span><Wrench size={11} style={{ verticalAlign: -1, marginRight: 3 }} />{o.volunteer_skills}</span>}
                        {o.volunteer_vehicle_type && <span><Truck size={11} style={{ verticalAlign: -1, marginRight: 3 }} />{o.volunteer_vehicle_type}</span>}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginBottom: 10 }}>Offered {fmtDateTime(o.created_at)}</div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button type="button" className="btn-success" disabled={busyId === o.id} onClick={() => confirm(o)}
                          style={{ flex: 1, padding: '8px 10px', fontSize: 12.5, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                          <CheckCircle2 size={14} /> {busyId === o.id ? 'Working…' : 'Confirm & Assign'}
                        </button>
                        <button type="button" className="btn-danger" disabled={busyId === o.id} onClick={() => setDeclineTarget(o)}
                          style={{ flex: 1, padding: '8px 10px', fontSize: 12.5, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                          <XCircle size={14} /> Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Panel>

            {decided.length > 0 && (
              <Panel title="Decided Offers">
                <div style={{ display: 'grid', gap: 8 }}>
                  {decided.map((o) => (
                    <div key={o.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--text)' }}>{o.volunteer_name}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
                          {o.status === 'CONFIRMED' ? 'Confirmed' : 'Declined'} {fmtDateTime(o.decided_at)}{o.decided_by_name ? ` by ${o.decided_by_name}` : ''}
                        </div>
                      </div>
                      <span style={{
                        fontSize: 11, fontWeight: 800, padding: '3px 9px', borderRadius: 999, whiteSpace: 'nowrap',
                        background: o.status === 'CONFIRMED' ? 'var(--green-soft)' : 'var(--surface-3)',
                        color: o.status === 'CONFIRMED' ? 'var(--green-text)' : 'var(--text-3)',
                        border: `1px solid ${o.status === 'CONFIRMED' ? 'var(--border-green)' : 'var(--border)'}`,
                      }}>{o.status === 'CONFIRMED' ? 'Confirmed' : 'Declined'}</span>
                    </div>
                  ))}
                </div>
              </Panel>
            )}
          </div>
        </div>
      )}

      {/* Chat bubble with the reporter and the response team */}
      {emergency && decided.some((o) => o.status === 'CONFIRMED') && <ChatPopup emergencyId={emergency.id} title="Request chat" openKey={chatKey} />}

      {/* Yes / No before an offer is declined */}
      {declineTarget && (
        <ConfirmDialog tone="danger" title="Decline this volunteer's offer?"
          message={`${declineTarget.volunteer_name} will be told the offer was declined. The request stays open for other volunteers.`}
          confirmLabel="Yes, decline" cancelLabel="No"
          onConfirm={async () => { const o = declineTarget; setDeclineTarget(null); await decline(o); }}
          onClose={() => setDeclineTarget(null)} />
      )}

      {action && (
        <ConfirmDialog tone={ACTIONS[action].tone} title={ACTIONS[action].title} message={ACTIONS[action].message}
          confirmLabel={ACTIONS[action].yes} cancelLabel="No" reasonLabel={ACTIONS[action].reason} reasonRequired={ACTIONS[action].reasonRequired}
          onConfirm={applyAction} onClose={() => setAction(null)} />
      )}
    </AdminLayout>
  );
}