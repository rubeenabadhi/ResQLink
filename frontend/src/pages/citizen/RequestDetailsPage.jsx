import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import {
  PAGE_MAX, STATUS_STYLE, SEVERITY_STYLE, chip, fmtDateTime, RequestStyles, Panel, Field,
  buildSteps, VerticalTimeline, LocationPanel, TeamPanel, DisabledAction,
} from '../../components/RequestParts';
import { ArrowLeft, Loader2, Radar, Printer, MessageSquare, Mic, Pencil, XCircle } from 'lucide-react';

// Full details of ONE request of the logged-in citizen. Opened from "View Details" in My Requests.
// Sections that have no data yet (volunteer, chat, calls, photos) are switched off and switch on later.
export default function RequestDetailsPage({ id }) {
  const { navigateTo } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  // Load the request from the backend
  useEffect(() => {
    if (!id) { setError('No request selected.'); return; }
    api.getCitizenEmergencyDetail(id).then(setData).catch(() => setError('Could not load this request.'));
  }, [id]);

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
  const needs = [data.requires_ambulance && 'Ambulance', data.requires_fire_service && 'Fire service', data.requires_police && 'Police'].filter(Boolean);

  return (
    <div style={{ background: 'var(--bg)', minHeight: '70vh', padding: '28px 20px 60px' }}>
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
                <DisabledAction icon={<MessageSquare size={15} />} reason="Available after a volunteer is assigned">Chat with coordinator</DisabledAction>
                <DisabledAction icon={<Mic size={15} />} reason="Available after a volunteer is assigned">Voice call</DisabledAction>
                <DisabledAction icon={<Pencil size={15} />} reason="Coming soon">Update details</DisabledAction>
                <DisabledAction icon={<XCircle size={15} />} reason="Coming soon">Cancel request</DisabledAction>
              </div>
            </Panel>
          </div>
        </div>
      </div>
    </div>
  );
}