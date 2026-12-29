import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import {
  PAGE_MAX, STATUS_STYLE, SEVERITY_STYLE, chip, fmtDateTime, RequestStyles, Panel, Field,
  buildSteps, VerticalTimeline, LocationPanel, TeamPanel, PhotosPanel,
} from '../../components/RequestParts';
import CallButtons from '../../components/CallButtons';
import ChatPopup from '../../components/ChatPopup';
import ConfirmDialog from '../../components/ConfirmDialog';
import CancelRequestDialog from '../../components/CancelRequestDialog';
import EditRequestModal from '../../components/EditRequestModal';
import { Toast } from '../../components/admin/AdminParts.jsx';
import { ArrowLeft, Loader2, Radar, Printer, Pencil, XCircle, Trash2, Star } from 'lucide-react';

// Full details of ONE request of the logged-in citizen. Opened from "View Details" in My Requests.
// Sections that have no data yet (volunteer, chat, calls, photos) are switched off and switch on later.
export default function RequestDetailsPage({ id }) {
  const { navigateTo } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null);     // null | 'edit' | 'cancel' | 'delete' | 'feedback'
  const [toast, setToast] = useState(null);     // { title, message, tone } success / error pop-up
  const [chatKey, setChatKey] = useState(0);

  // Load the request from the backend
  useEffect(() => {
    if (!id) { setError('No request selected.'); return; }
    api.getCitizenEmergencyDetail(id).then(setData).catch(() => setError('Could not load this request.'));
  }, [id]);

  // Keep the status fresh while the request is open (volunteer updates, coordinator decisions)
  useEffect(() => {
    if (!id || !data || ['RESOLVED', 'CANCELLED'].includes(data.status)) return undefined;
    const timer = setInterval(() => { if (document.visibilityState === 'visible') api.getCitizenEmergencyDetail(id).then(setData).catch(() => {}); }, 30000);
    return () => clearInterval(timer);
  }, [id, data?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  // Actions (each is confirmed in a pop-up first; the result is shown as a success / error message)
  const doCancel = async (reason) => {
    setData(await api.citizenCancelEmergency(id, reason));
    setModal(null);
    setToast({ title: 'Request cancelled', message: 'Your request has been cancelled. The team has been informed.', tone: 'success' });
  };
  const doDelete = async () => {
    await api.citizenDeleteEmergency(id);
    navigateTo('my-requests', { notice: 'Request deleted from your history.' });
  };

  // The 5 progress steps, built from the status history
  const steps = useMemo(() => (data ? buildSteps(data.status, data.status_history, data.created_at) : []), [data]);

  const back = (
    <button onClick={() => navigateTo('my-requests')} style={{ background: 'none', border: 'none', color: 'var(--royal-text)', fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, padding: 0, marginBottom: 14 }}>
      <ArrowLeft size={15} /> Back to My Emergency Requests
    </button>
  );

  if (error) return <div style={{ maxWidth: PAGE_MAX, margin: '0 auto', padding: '28px 20px' }}>{back}<div style={{ color: 'var(--red-text)' }}>{error}</div></div>;
  if (!data) return <div style={{ padding: 80, textAlign: 'center', color: 'var(--text-3)' }}><Loader2 className="spin" size={26} /></div>;

  // Ambulance / fire / police that the citizen asked for
  const isOpen = !['RESOLVED', 'CANCELLED'].includes(data.status);
  // Once the volunteers are on the way or on site the reporter can no longer edit or cancel (talk to the team instead)
  const locked = data.status === 'IN_PROGRESS';
  const needs = [data.requires_ambulance && 'Ambulance', data.requires_fire_service && 'Fire service', data.requires_police && 'Police'].filter(Boolean);

  return (
    <div className="rq-green" style={{ background: 'var(--bg)', minHeight: '70vh', padding: '28px 20px 60px' }}>
      <RequestStyles />
      <div style={{ maxWidth: PAGE_MAX, margin: '0 auto' }}>
        {back}

        {/* Title row */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap', marginBottom: 20 }}>
          <div>
            <h1 style={{ fontSize: 28, fontWeight: 800, color: 'var(--text)', margin: 0 }}>Emergency Request Details</h1>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
              <span className="font-mono" style={{ fontSize: 13, fontWeight: 700, color: 'var(--royal-text)' }}>{data.tracking_id}</span>
              <span style={chip(STATUS_STYLE[data.status] || STATUS_STYLE.DEFAULT)}>{data.status_display}</span>
              <span style={chip(SEVERITY_STYLE[data.severity] || SEVERITY_STYLE.LOW)}>{data.severity_display}</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 6 }}>Submitted {fmtDateTime(data.created_at)} · Last updated {fmtDateTime(data.updated_at)}</div>
          </div>
          <div className="no-print" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn-primary" onClick={() => navigateTo('guest-track', { trackingId: data.tracking_id })} style={{ padding: '10px 16px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Radar size={15} /> Track Live Status
            </button>
            <button className="btn-outline" onClick={() => window.print()} style={{ padding: '10px 16px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Printer size={15} /> Print Summary
            </button>
          </div>
        </div>

        <div className="rq-grid">
          {/* Left column */}
          <div className="rq-col">
            <Panel title="Emergency Overview">
              <div className="rq-fields">
                <Field mono label="Request ID">{data.tracking_id}</Field>
                <Field label="Emergency Type">{data.emergency_type_display}</Field>
                <Field label="Severity">{data.severity_display}</Field>
                <Field label="Current Status">{data.status_display}</Field>
                <Field label="People Affected">{String(data.affected_people_count || 1)}</Field>
                <Field label="Contact Number">{data.reporter_phone}</Field>
              </div>
            </Panel>

            <Panel title="Incident Description">
              <div style={{ fontSize: 14, color: 'var(--text)', lineHeight: 1.65, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{data.description}</div>
              <div style={{ marginTop: 14 }}>
                <Field label="Services requested">{needs.length ? needs.join(' · ') : 'None selected'}</Field>
              </div>
            </Panel>

            <PhotosPanel emergencyId={data.id} canManage canUpload trackingId={data.tracking_id} />

            <LocationPanel address={data.address} landmark={data.landmark} latitude={data.latitude} longitude={data.longitude} />
          </div>

          {/* Right column */}
          <div className="rq-col">
            <TeamPanel status={data.status} volunteer={data.assigned_volunteer} />

            <Panel title="Request Status Timeline">
              <VerticalTimeline steps={steps} />
              {data.status === 'CANCELLED' && <div style={{ marginTop: 14, fontSize: 13, color: 'var(--red-text)', fontWeight: 700 }}>This request was cancelled.</div>}
            </Panel>

            <Panel title="Actions" className="no-print">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {/* Voice / video call with the assigned volunteer: enabled once a volunteer is confirmed */}
                <CallButtons emergencyId={data.id} enabled={['ASSIGNED', 'IN_PROGRESS'].includes(data.status)}
                  onChat={() => setChatKey((k) => k + 1)}
                  back="request-details" backParams={{ id: data.id }} />
                {isOpen && (
                  <>
                    <button type="button" className="btn-outline" disabled={locked} title={locked ? 'The response is in progress, so details can no longer be changed' : undefined} onClick={() => setModal('edit')} style={{ opacity: locked ? 0.55 : 1, cursor: locked ? 'not-allowed' : 'pointer', padding: '10px 12px', borderRadius: 8, fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                      <Pencil size={15} /> Update details
                    </button>
                    <button type="button" className="btn-danger" disabled={locked} title={locked ? 'The response is in progress, so the request can no longer be cancelled' : undefined} onClick={() => setModal('cancel')} style={{ padding: '10px 12px', borderRadius: 8, fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                      <XCircle size={15} /> Cancel request
                    </button>
                    {locked && (
                      <div role="note" style={{ fontSize: 12, color: 'var(--text-2)', background: 'var(--amber-soft)', border: '1px solid var(--border-amber)', borderRadius: 8, padding: '8px 10px', lineHeight: 1.45 }}>
                        The response team is already working on this request, so it can no longer be edited or cancelled. Please use the chat or a call to tell them anything.
                      </div>
                    )}
                  </>
                )}
                {data.status === 'RESOLVED' && (data.feedback ? (
                  <div style={{ fontSize: 13, color: 'var(--text-2)', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Star size={15} fill="#f59e0b" color="#f59e0b" /> You rated this response {data.feedback.rating}/5. Thank you!
                  </div>
                ) : (
                  <button type="button" className="btn-primary" onClick={() => navigateTo('request-feedback', { id: data.id })} style={{ padding: '10px 12px', borderRadius: 8, fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                    <Star size={15} /> Rate the response
                  </button>
                ))}
                {!isOpen && (
                  <button type="button" className="btn-outline" onClick={() => setModal('delete')} style={{ padding: '10px 12px', borderRadius: 8, fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: 'var(--red-text)' }}>
                    <Trash2 size={15} /> Delete from my history
                  </button>
                )}
              </div>
            </Panel>
          </div>
        </div>
      </div>

      {/* Chat bubble (bottom-right) shared with the assigned team and the coordinator */}
      <ChatPopup emergencyId={data.id} title="Chat with the response team" openKey={chatKey} />

      {/* Pop-ups: confirmations, forms and the success / error message */}
      {modal === 'edit' && (
        <EditRequestModal request={data} onClose={() => setModal(null)}
          onDone={(updated) => { setData(updated); setModal(null); setToast({ title: 'Request updated', message: 'The team can see your changes on the timeline.', tone: 'success' }); }} />
      )}
      {modal === 'cancel' && (
        <CancelRequestDialog ticket={data.tracking_id} onConfirm={doCancel} onClose={() => setModal(null)} />
      )}
      {modal === 'delete' && (
        <ConfirmDialog tone="danger" title="Delete this request from your history?" confirmLabel="Yes, delete" cancelLabel="No"
          message="It will disappear from your list. The coordinators keep a record of it for safety."
          onConfirm={doDelete} onClose={() => setModal(null)} />
      )}
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </div>
  );
}