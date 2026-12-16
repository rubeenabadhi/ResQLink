import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Loader2, ShieldCheck, XCircle } from 'lucide-react';

// The reasons a reporter can pick from. "OTHER" opens a text box that must be filled in.
const REASONS = [
  { id: 'safe',      label: 'We are already safe',                        hint: 'The situation is over, or we moved to a safe place.' },
  { id: 'helped',    label: 'Another rescue team or someone nearby helped us', hint: 'Local help, another agency or volunteers reached us first.' },
  { id: 'duplicate', label: 'Someone else already requested help',        hint: 'A family member or neighbour submitted another request for this place.' },
  { id: 'mistake',   label: 'Requested by mistake or as a test',          hint: 'The request was sent by accident.' },
  { id: 'other',     label: 'Other reason',                               hint: '' },
];

// Yes / No pop-up for cancelling a help request. A reason is COMPULSORY:
// either one of the options above, or (for "Other reason") a written one of at least 3 characters.
//   onConfirm(reasonText) : async; if it throws, the message is shown inside the pop-up
//   onClose               : called for "No, keep it", Esc or a click outside
export default function CancelRequestDialog({ ticket, onConfirm, onClose }) {
  const [choice, setChoice] = useState('');        // id of the selected reason
  const [other, setOther] = useState('');          // text for "Other reason"
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // The reason that will be saved with the request
  const picked = REASONS.find((r) => r.id === choice);
  const reasonText = !picked ? '' : picked.id === 'other' ? `Other: ${other.trim()}` : picked.label;
  const valid = !!picked && (picked.id !== 'other' || other.trim().length >= 3);

  const submit = async (e) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true); setError('');
    try {
      await onConfirm(reasonText);                  // the parent closes the pop-up after success
    } catch (err) {
      setError(err?.message || 'Could not cancel the request. Please try again.');
      setBusy(false);
    }
  };

  return createPortal(
    <div className="modal-overlay" role="presentation"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}
      onKeyDown={(e) => { if (e.key === 'Escape' && !busy) onClose(); }}>
      <form className="modal" role="alertdialog" aria-modal="true" aria-labelledby="cr-title" onSubmit={submit}
        style={{ maxWidth: 520, maxHeight: '92vh', overflowY: 'auto', padding: 0 }}>
        {/* Safety banner, as in the design: if danger is real, call 112 */}
        <div style={{ background: 'var(--red)', color: '#fff', padding: '10px 18px', fontSize: 12.5, display: 'flex', gap: 8, alignItems: 'center', borderRadius: 'var(--radius-lg) var(--radius-lg) 0 0' }}>
          <AlertTriangle size={15} style={{ flexShrink: 0 }} />
          <span>Are you in immediate danger? If it is getting worse, do not cancel. Call <b>112</b> now.</span>
        </div>

        <div style={{ padding: '22px 24px 20px' }}>
          {ticket && <div className="font-mono" style={{ fontSize: 11, fontWeight: 700, color: 'var(--teal-text)', marginBottom: 6 }}>Ticket {ticket}</div>}
          <h2 id="cr-title" style={{ margin: 0, fontSize: 22, fontWeight: 800, color: 'var(--text)' }}>Cancel Emergency Help Request?</h2>
          <p style={{ margin: '6px 0 16px', fontSize: 13, color: 'var(--text-2)' }}>Volunteers and the coordinator will be told this request is no longer needed.</p>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>Why do you want to cancel? <span style={{ color: 'var(--red-text)' }}>*</span></div>
            <div className="font-mono" style={{ fontSize: 10.5, color: 'var(--text-3)' }}>Select one reason</div>
          </div>

          <div role="radiogroup" aria-label="Reason for cancelling" style={{ display: 'grid', gap: 8 }}>
            {REASONS.map((r) => {
              const on = choice === r.id;
              return (
                <label key={r.id} style={{
                  display: 'flex', gap: 10, alignItems: 'flex-start', padding: '11px 13px', borderRadius: 10, cursor: 'pointer',
                  background: on ? 'var(--teal-soft)' : 'var(--surface-2, var(--surface))',
                  border: `1px solid ${on ? 'var(--teal)' : 'var(--border)'}`,
                }}>
                  <input type="radio" name="cancel-reason" checked={on} onChange={() => { setChoice(r.id); setError(''); }} style={{ marginTop: 3, accentColor: 'var(--teal)' }} />
                  <span>
                    <span style={{ display: 'block', fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }}>{r.label}</span>
                    {r.hint && <span style={{ display: 'block', fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>{r.hint}</span>}
                  </span>
                </label>
              );
            })}
          </div>

          {/* Compulsory text box for "Other reason" */}
          {choice === 'other' && (
            <div style={{ marginTop: 10 }}>
              <textarea className="input-field" rows={3} maxLength={300} autoFocus value={other} onChange={(e) => setOther(e.target.value)}
                placeholder="Write your reason here (required)" aria-label="Other reason" aria-required="true"
                style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical', borderColor: other.trim().length < 3 ? 'var(--border-red)' : undefined }} />
              <div style={{ fontSize: 11.5, marginTop: 4, color: other.trim().length < 3 ? 'var(--red-text)' : 'var(--text-3)' }}>
                {other.trim().length < 3 ? 'Please write your reason (at least 3 characters).' : `${other.length}/300`}
              </div>
            </div>
          )}

          <div style={{ marginTop: 14, padding: '11px 13px', borderRadius: 10, background: 'var(--teal-soft)', border: '1px solid var(--border-teal)', fontSize: 12, color: 'var(--text-2)', display: 'grid', gap: 5 }}>
            <div className="font-mono" style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--teal-text)' }}>WHAT HAPPENS WHEN YOU CANCEL</div>
            {['The response team is released to help other people nearby.', 'The cancellation and your reason are saved on the request timeline.', 'You can submit a new request at any time if things change.'].map((t) => (
              <div key={t} style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}><CheckCircle2 size={13} style={{ marginTop: 2, color: 'var(--teal-text)', flexShrink: 0 }} />{t}</div>
            ))}
          </div>

          {error && <div role="alert" style={{ marginTop: 12, fontSize: 13, color: 'var(--red-text)', fontWeight: 700 }}>{error}</div>}

          <div style={{ display: 'flex', gap: 10, marginTop: 18, flexWrap: 'wrap' }}>
            <button type="submit" className="btn-danger" disabled={!valid || busy}
              style={{ flex: '1 1 200px', padding: '11px 14px', borderRadius: 8, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              {busy ? <Loader2 size={15} className="spin" /> : <XCircle size={15} />} Yes, cancel help request
            </button>
            <button type="button" className="btn-dark" onClick={onClose} disabled={busy}
              style={{ flex: '1 1 200px', padding: '11px 14px', borderRadius: 8, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <ShieldCheck size={15} /> No, keep the team coming
            </button>
          </div>
        </div>
      </form>
    </div>,
    document.body,
  );
}
