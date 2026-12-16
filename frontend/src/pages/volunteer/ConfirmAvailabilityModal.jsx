import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { HeartHandshake, CheckCircle2, Info, MapPin, Users } from 'lucide-react';
import { api } from '../../api/client.js';
import { STATUS_STYLE, SEVERITY_STYLE, chip } from "../../components/RequestParts.jsx";

// Two-step modal: (1) the volunteer confirms they are available to help with this one emergency,
// (2) on success, a short confirmation screen — matching the "Confirm Your Availability" /
// "Availability Submitted" flow. The offer still needs an Admin's final confirmation before the
// volunteer is actually assigned, so this never claims the assignment is final.
export default function ConfirmAvailabilityModal({ emergency, onClose, onSubmitted }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      const offer = await api.offerToHelpEmergency(emergency.id);
      setSubmitted(true);
      onSubmitted(offer);
    } catch (err) {
      setError(err.message || 'Could not submit your availability. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className="modal-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="avail-title" style={{ maxWidth: 440, textAlign: submitted ? 'center' : 'left' }}>
        {!submitted ? (
          <>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 14 }}>
              <span style={{ width: 42, height: 42, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, background: 'var(--teal-soft)', color: 'var(--teal-text)' }}>
                <HeartHandshake size={22} />
              </span>
              <h2 id="avail-title" style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'var(--text)' }}>Confirm Your Availability</h2>
            </div>

            <div style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 12, padding: '12px 14px', marginBottom: 14 }}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                <span style={chip(STATUS_STYLE[emergency.status] || STATUS_STYLE.DEFAULT)}>{emergency.status_display || emergency.status}</span>
                <span style={chip(SEVERITY_STYLE[emergency.severity] || SEVERITY_STYLE.LOW)}>{emergency.severity_display || emergency.severity}</span>
              </div>
              <div style={{ fontSize: 14.5, fontWeight: 800, color: 'var(--text)' }}>{emergency.emergency_type_display || emergency.emergency_type}</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-2)', display: 'flex', gap: 6, alignItems: 'flex-start', marginTop: 6 }}>
                <MapPin size={13} style={{ marginTop: 2, flexShrink: 0 }} /> {emergency.landmark || emergency.address}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-2)', display: 'flex', gap: 6, alignItems: 'center', marginTop: 4 }}>
                <Users size={13} /> {emergency.affected_people_count || 1} affected
              </div>
            </div>

            <p style={{ fontSize: 13, color: 'var(--text-2)', margin: '0 0 14px' }}>
              You are offering to help with this emergency. An Admin coordinator will review your offer and confirm the assignment.
            </p>

            <div style={{ display: 'flex', gap: 8, fontSize: 12, color: 'var(--text-2)', background: 'var(--amber-soft)', border: '1px solid var(--border-amber)', borderRadius: 10, padding: '10px 12px', marginBottom: 16 }}>
              <Info size={14} style={{ flexShrink: 0, marginTop: 1 }} />
              This does not assign you yet. You will be notified once a coordinator confirms.
            </div>

            {error && <div role="alert" style={{ color: 'var(--red-text)', fontSize: 13, fontWeight: 600, marginBottom: 10 }}>{error}</div>}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
              <button type="button" className="btn-outline" onClick={onClose} disabled={busy}>Cancel</button>
              <button type="button" onClick={confirm} disabled={busy} className="btn-success" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <HeartHandshake size={15} /> {busy ? 'Submitting…' : "I'm Available to Help"}
              </button>
            </div>
          </>
        ) : (
          <>
            <CheckCircle2 size={40} style={{ color: 'var(--green-text)', margin: '6px auto 10px', display: 'block' }} />
            <h2 style={{ margin: '0 0 6px', fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>Availability Submitted</h2>
            <p style={{ fontSize: 13.5, color: 'var(--text-2)', margin: '0 0 18px' }}>
              Thank you! Your response has been sent to the Admin coordinator.
            </p>
            <div style={{ background: 'var(--amber-soft)', border: '1px solid var(--border-amber)', color: 'var(--amber-text)', borderRadius: 10, padding: '10px 14px', fontSize: 12.5, fontWeight: 700, marginBottom: 18 }}>
              Awaiting Coordinator Approval
            </div>
            <button type="button" className="btn-success" onClick={onClose} style={{ width: '100%' }}>Close</button>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}