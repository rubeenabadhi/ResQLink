import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import { LoadingBlock, ErrorBlock } from '../../components/admin/AdminParts.jsx';
import ConfirmAvailabilityModal from './ConfirmAvailabilityModal.jsx';
import { callButtonStyle, ringAndOpenCall } from '../../components/CallButtons.jsx';
import ChatPopup from '../../components/ChatPopup.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import { Toast } from '../../components/admin/AdminParts.jsx';
import {
  PAGE_MAX, RequestStyles, Panel, Field, LocationPanel, UpdatesList, PhotosPanel,
  STATUS_STYLE, SEVERITY_STYLE, chip, fmtDateTime,
} from '../../components/RequestParts.jsx';
import {
  ArrowLeft, HeartHandshake, CheckCircle2, Hourglass, Ban, Siren, Flame, ShieldAlert,
  Phone, Mic, Video, MessageSquare, XCircle, Info, BadgeCheck, Clock,
} from 'lucide-react';

const OPEN = ['REPORTED', 'VERIFIED', 'ACKNOWLEDGED'];           // stages where a volunteer can still offer
const LIVE = ['ASSIGNED', 'IN_PROGRESS'];                         // stages where a call can happen
const EDGE = { CRITICAL: 'var(--border-critical)', HIGH: 'var(--red-text)', MEDIUM: 'var(--amber-text)', LOW: 'var(--teal-text)' };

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
.avd-meta { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.avd-tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
@media (max-width: 520px) { .avd-meta { grid-template-columns: minmax(0, 1fr); } }
`;

// Small label above a value (ID, Reported, ...)
const MetaBox = ({ label, children }) => (
  <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: '8px 12px', minWidth: 120 }}>
    <div style={{ fontSize: 9.5, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--text-3)' }}>{label}</div>
    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', marginTop: 2 }}>{children}</div>
  </div>
);

// One small square action under "Incident desk"
// mode = 'audio' | 'video' gives the coloured call style; without it the tile stays a plain outline button (Chat)
const Tile = ({ icon, label, onClick, disabled, title, mode }) => (
  <button type="button" className={mode ? undefined : 'btn-outline'} disabled={disabled} title={title} onClick={onClick}
    style={{ padding: '12px 6px', borderRadius: 10, fontSize: 11.5, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, ...(mode ? callButtonStyle(mode, !disabled) : {}) }}>
    {icon}{label}
  </button>
);

// The volunteer's read-only view of one open emergency, with the action to offer to help.
export default function AvailableRequestDetailPage() {
  const { pageParams, navigateTo } = useAuth();
  const id = pageParams?.id;
  const [emergency, setEmergency] = useState(null);
  const [myOffer, setMyOffer] = useState(null);   // this volunteer's own offer on this emergency, if any
  const [error, setError] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);
  const [step, setStep] = useState(null);        // the task step waiting for the Yes / No answer: 'on_the_way' | 'arrived' | 'completed'
  const [toast, setToast] = useState(null);      // success / error message
  const [chatKey, setChatKey] = useState(0);     // the Chat tile bumps this to open the chat window

  // silent = background refresh: no error screen if one refresh fails
  const load = (silent = false) => {
    if (!silent) setError('');
    Promise.all([api.getAvailableEmergencyDetail(id), api.getMyOffers()])
      .then(([detail, offers]) => {
        setEmergency(detail);
        setMyOffer((offers?.results || []).find((o) => o.emergency.id === detail.id) || null);
      })
      .catch((e) => { if (!silent) setError(e.message || 'Could not load this request.'); });
  };
  useEffect(load, [id]);

  // Once assigned, keep the page fresh so the coordinator's sign-off shows up without a reload
  useEffect(() => {
    if (myOffer?.status !== 'CONFIRMED' || !emergency || !LIVE.includes(emergency.status)) return undefined;
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load(true); }, 30000);
    return () => clearInterval(timer);
  }, [myOffer?.status, emergency?.status, id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <div style={{ padding: 40 }}><ErrorBlock message={error} onRetry={load} /></div>;
  if (!emergency) return <LoadingBlock text="Loading request…" />;

  const canOffer = !myOffer && OPEN.includes(emergency.status);
  const callOpen = myOffer?.status === 'CONFIRMED' && LIVE.includes(emergency.status);

  // Task progress, worked out from the request itself
  const assignedToMe = myOffer?.status === 'CONFIRMED';
  const started = emergency.status === 'IN_PROGRESS';
  const arrived = (emergency.status_history || []).some((h) => /has arrived/i.test(h.notes || ''));
  const completed = Boolean(emergency.completion_requested_at);
  const STEPS = {
    on_the_way: { title: 'Start: on the way?', message: 'The reporter and the coordinator will see that you are on your way.', yes: 'Yes, I am on the way', done: 'Marked as on the way.' },
    arrived: { title: 'Have you arrived?', message: 'The reporter and the coordinator will see that you reached the location.', yes: 'Yes, I have arrived', done: 'Arrival recorded.' },
    completed: { title: 'Mark the task completed?', message: 'The coordinator will review your work and sign it off. You cannot undo this.', yes: 'Yes, mark completed', done: 'Marked completed. Waiting for the coordinator to sign off.' },
  };
  const submitStep = async (notes) => {
    const updated = await api.volunteerProgress(emergency.id, step, notes);
    setEmergency(updated);
    setToast({ title: 'Updated', message: STEPS[step].done, tone: 'success' });
    setStep(null);
  };
  // Rings the reporter and the rest of the team first, then opens the call
  const startCall = (mode) => ringAndOpenCall(navigateTo, { emergencyId: emergency.id, mode, back: 'volunteer-available-details', backParams: { id: emergency.id } });
  const needs = [
    emergency.requires_ambulance && { icon: <Siren size={14} />, text: 'Ambulance required' },
    emergency.requires_fire_service && { icon: <Flame size={14} />, text: 'Fire service required' },
    emergency.requires_police && { icon: <ShieldAlert size={14} />, text: 'Police required' },
  ].filter(Boolean);

  return (
    <div className="animate-fade-in" style={{ background: 'var(--bg)', minHeight: '70vh', padding: '24px 20px 60px' }}>
      <style>{CSS}</style>
      <RequestStyles />
      <div style={{ maxWidth: PAGE_MAX, margin: '0 auto' }}>

        {/* Back link + breadcrumb */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
          <button type="button" onClick={() => navigateTo('volunteer-available')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', color: 'var(--text-2)', fontSize: 13, fontWeight: 700, cursor: 'pointer', padding: 0 }}>
            <ArrowLeft size={15} /> Back to Available Requests
          </button>
          <span className="font-mono" style={{ fontSize: 11, color: 'var(--text-3)' }}>
            Volunteer Portal &rsaquo; Available Requests &rsaquo; <span style={{ color: 'var(--teal-text)', fontWeight: 700 }}>{emergency.tracking_id}</span>
          </span>
        </div>

        {/* Status badges */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          {emergency.status === 'VERIFIED' && (
            <span style={{ ...chip({ bg: 'var(--green-soft)', color: 'var(--green-text)', border: 'var(--border-green)' }), display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <BadgeCheck size={11} /> Verified by coordinator
            </span>
          )}
          <span style={chip(STATUS_STYLE[emergency.status] || STATUS_STYLE.DEFAULT)}>{emergency.status_display || emergency.status}</span>
          <span style={chip(SEVERITY_STYLE[emergency.severity] || SEVERITY_STYLE.LOW)}>{emergency.severity_display || emergency.severity} priority</span>
        </div>

        {/* Title + key facts */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap', marginBottom: 20 }}>
          <div>
            <h1 style={{ fontSize: 28, fontWeight: 800, color: 'var(--text)', margin: 0, letterSpacing: '-0.02em' }}>Emergency Request Details</h1>
            <p style={{ color: 'var(--text-2)', fontSize: 14, margin: '4px 0 0' }}>Please read the details carefully before offering to help.</p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <MetaBox label="Request ID"><span className="font-mono">{emergency.tracking_id}</span></MetaBox>
            <MetaBox label="Reported">{timeAgo(emergency.created_at)}</MetaBox>
            <MetaBox label="Affected">{emergency.affected_people_count} {emergency.affected_people_count === 1 ? 'person' : 'people'}</MetaBox>
          </div>
        </div>

        <div className="rq-grid">
          {/* ───── Left column ───── */}
          <div className="rq-col">
            <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderLeft: `4px solid ${EDGE[emergency.severity] || 'var(--border)'}`, borderRadius: 14, padding: '18px 20px', boxShadow: 'var(--shadow-sm)' }}>
              <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--text-3)' }}>Incident category</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', margin: '6px 0 12px' }}>
                <h2 style={{ fontSize: 20, fontWeight: 800, color: 'var(--text)', margin: 0 }}>{emergency.title}</h2>
                <span style={chip({ bg: 'var(--royal-soft)', color: 'var(--royal-text)', border: 'var(--border-primary)' })}>{emergency.emergency_type_display || emergency.emergency_type}</span>
              </div>
              <div style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 10, padding: '14px 16px', fontSize: 14, color: 'var(--text)', lineHeight: 1.65, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                {emergency.description}
              </div>
            </div>

            <Panel title="Situation & Help Needed">
              <div className="rq-fields" style={{ marginBottom: needs.length ? 14 : 0 }}>
                <Field label="People affected">{emergency.affected_people_count}</Field>
                <Field label="Reported by">{emergency.reporter_name} ({emergency.reporter_type === 'GUEST' ? 'Guest' : 'Citizen'})</Field>
                <Field label="Reported at">{fmtDateTime(emergency.created_at)}</Field>
              </div>
              {needs.length > 0 ? (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {needs.map((n) => (
                    <span key={n.text} style={{ ...chip(SEVERITY_STYLE.HIGH), textTransform: 'none', display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, padding: '5px 11px' }}>{n.icon} {n.text}</span>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 13, color: 'var(--text-3)' }}>No emergency services were requested by the reporter.</div>
              )}
            </Panel>

            <PhotosPanel emergencyId={emergency.id} canManage={assignedToMe} canUpload={assignedToMe} canPublish={assignedToMe} trackingId={emergency.tracking_id} />

            <LocationPanel address={emergency.address} landmark={emergency.landmark} latitude={emergency.latitude} longitude={emergency.longitude} />
          </div>

          {/* ───── Right column ───── */}
          <div className="rq-col">

            {/* Main call to action: dark card */}
            <div style={{ background: 'linear-gradient(160deg, var(--navy), var(--navy-2))', borderRadius: 14, padding: '20px', color: '#fff', boxShadow: 'var(--shadow-sm)' }}>
              <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.1em', textTransform: 'uppercase', opacity: .7 }}>Field deployment</div>
              <div style={{ fontSize: 18, fontWeight: 800, margin: '6px 0 4px' }}>Can you help with this emergency?</div>
              <div style={{ fontSize: 12.5, opacity: .75, lineHeight: 1.5, marginBottom: 16 }}>
                Your prompt response helps the coordinator dispatch relief without delay.
              </div>

              {canOffer && (
                <>
                  <button type="button" className="btn-success" onClick={() => setShowConfirm(true)}
                    style={{ width: '100%', padding: '12px 14px', borderRadius: 10, fontSize: 13, fontWeight: 800, letterSpacing: '.04em', textTransform: 'uppercase', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                    <HeartHandshake size={16} /> I'm available to help
                  </button>
                  <button type="button" onClick={() => navigateTo('volunteer-available')}
                    style={{ width: '100%', marginTop: 8, padding: '10px 14px', borderRadius: 10, fontSize: 12.5, fontWeight: 700, background: 'rgba(255,255,255,.08)', border: '1px solid rgba(255,255,255,.18)', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                    <XCircle size={14} /> Cannot help / Skip
                  </button>
                </>
              )}
              {myOffer?.status === 'PENDING' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--amber-soft)', color: 'var(--amber-text)', border: '1px solid var(--border-amber)', borderRadius: 10, padding: '11px 14px', fontSize: 13, fontWeight: 700 }}>
                  <Hourglass size={15} /> Awaiting coordinator approval
                </div>
              )}
              {myOffer?.status === 'CONFIRMED' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--green-soft)', color: 'var(--green-text)', border: '1px solid var(--border-green)', borderRadius: 10, padding: '11px 14px', fontSize: 13, fontWeight: 700 }}>
                  <CheckCircle2 size={15} /> You are assigned to this request
                </div>
              )}
              {myOffer?.status === 'DECLINED' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--surface-3)', color: 'var(--text-3)', border: '1px solid var(--border)', borderRadius: 10, padding: '11px 14px', fontSize: 13, fontWeight: 700 }}>
                  <Ban size={15} /> Offer not taken up
                </div>
              )}
              {!canOffer && !myOffer && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(255,255,255,.08)', border: '1px solid rgba(255,255,255,.18)', borderRadius: 10, padding: '11px 14px', fontSize: 13, fontWeight: 700 }}>
                  <Ban size={15} /> This request has already been assigned
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginTop: 14, fontSize: 11.5, opacity: .75, lineHeight: 1.5 }}>
                <Info size={13} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>Letting us know you are available helps the coordinator. The coordinator will confirm your assignment before you start.</span>
              </div>
            </div>

            {/* My task: only for the volunteer the coordinator confirmed */}
            {assignedToMe && (
              <Panel title="My Task">
                {emergency.status === 'RESOLVED' ? (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--green-text)', fontWeight: 700, fontSize: 13.5 }}>
                    <CheckCircle2 size={16} /> Mission signed off by the coordinator. Thank you for your help!
                  </div>
                ) : emergency.status === 'CANCELLED' ? (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--text-3)', fontWeight: 700, fontSize: 13.5 }}>
                    <Ban size={16} /> This request was cancelled. No further action is needed.
                  </div>
                ) : (
                  <div style={{ display: 'grid', gap: 8 }}>
                    <button type="button" className="btn-primary" disabled={started} onClick={() => setStep('on_the_way')} style={{ padding: '11px 12px', borderRadius: 10, fontSize: 13 }}>
                      {started ? '✓ On the way' : 'I am on the way'}
                    </button>
                    <button type="button" className="btn-primary" disabled={!started || arrived} onClick={() => setStep('arrived')} style={{ padding: '11px 12px', borderRadius: 10, fontSize: 13 }}>
                      {arrived ? '✓ Arrived at location' : 'I have arrived'}
                    </button>
                    <button type="button" className="btn-success" disabled={!started || completed} onClick={() => setStep('completed')} style={{ padding: '11px 12px', borderRadius: 10, fontSize: 13 }}>
                      {completed ? '✓ Completed, awaiting sign-off' : 'Mark task completed'}
                    </button>
                  </div>
                )}
              </Panel>
            )}

            {/* Reporter contact + communication */}
            <Panel title="Incident Desk">
              <Field label="Reporter">{emergency.reporter_name}</Field>
              <div style={{ height: 10 }} />
              <Field label="Phone" mono>{emergency.reporter_phone}</Field>
              {emergency.reporter_phone && (
                <a href={`tel:${emergency.reporter_phone}`} className="btn-outline" style={{ marginTop: 12, padding: '9px 12px', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, textDecoration: 'none', fontSize: 13 }}>
                  <Phone size={14} /> Call Reporter
                </a>
              )}
              <div className="avd-tiles" style={{ marginTop: 10 }}>
                <Tile mode="audio" icon={<Mic size={16} />} label="Voice call" disabled={!callOpen} onClick={() => startCall('audio')}
                  title={callOpen ? 'Start a voice call' : 'Available once you are confirmed for this request'} />
                <Tile icon={<MessageSquare size={16} />} label="Chat" disabled={!callOpen} onClick={() => setChatKey((k) => k + 1)}
                  title={callOpen ? 'Open the chat' : 'Available once you are confirmed for this request'} />
                <Tile mode="video" icon={<Video size={16} />} label="Video call" disabled={!callOpen} onClick={() => startCall('video')}
                  title={callOpen ? 'Start a video call' : 'Available once you are confirmed for this request'} />
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 10, display: 'flex', gap: 6, alignItems: 'center' }}>
                <Clock size={12} /> Calls open after the coordinator confirms you.
              </div>
            </Panel>

            <Panel title="Request Activity Timeline">
              <UpdatesList history={emergency.status_history} />
            </Panel>
          </div>
        </div>
      </div>

      {/* Chat bubble: only once the coordinator has confirmed this volunteer */}
      {assignedToMe && <ChatPopup emergencyId={emergency.id} title="Request chat" openKey={chatKey} />}

      {step && (
        <ConfirmDialog title={STEPS[step].title} message={STEPS[step].message} confirmLabel={STEPS[step].yes} cancelLabel="No"
          reasonLabel={step === 'completed' ? 'Short note for the coordinator' : undefined}
          onConfirm={submitStep} onClose={() => setStep(null)} />
      )}
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}

      {showConfirm && (
        <ConfirmAvailabilityModal emergency={emergency}
          onSubmitted={(offer) => setMyOffer(offer)}
          onClose={() => setShowConfirm(false)} />
      )}
    </div>
  );
}
