import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, HelpCircle, Loader2 } from 'lucide-react';

// Yes / No question pop-up used before any action that changes a request (cancel, delete, sign-off...).
//   title, message   : the question
//   confirmLabel     : text of the Yes button, e.g. 'Yes, delete'
//   cancelLabel      : text of the No button
//   tone             : 'danger' (red) or 'primary' (blue)
//   reasonLabel      : when given, a reason box is shown (e.g. 'Reason for cancelling')
//   reasonRequired   : the Yes button stays off until a reason is typed
//   onConfirm(reason): async function; if it throws, the error message is shown inside the pop-up
//   onClose          : called for No / Esc / click outside
export default function ConfirmDialog({
  title, message, confirmLabel = 'Yes', cancelLabel = 'No', tone = 'primary',
  reasonLabel, reasonRequired = false, onConfirm, onClose,
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const danger = tone === 'danger';
  const canConfirm = !busy && (!reasonLabel || !reasonRequired || reason.trim().length >= 3);

  const confirm = async (e) => {
    e.preventDefault();
    if (!canConfirm) return;
    setBusy(true); setError('');
    try {
      await onConfirm(reason.trim());           // the parent closes the pop-up after success
    } catch (err) {
      setError(err?.message || 'Something went wrong. Please try again.');
      setBusy(false);
    }
  };

  return createPortal(
    <div className="modal-overlay" role="presentation"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}
      onKeyDown={(e) => { if (e.key === 'Escape' && !busy) onClose(); }}>
      <form className="modal" role="alertdialog" aria-modal="true" aria-labelledby="cfm-title" onSubmit={confirm} style={{ maxWidth: 440 }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <span style={{ width: 42, height: 42, borderRadius: 12, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: danger ? 'var(--red-soft)' : 'var(--royal-soft, #e0e7ff)', color: danger ? 'var(--red-text)' : 'var(--royal-text, #1d4ed8)' }}>
            {danger ? <AlertTriangle size={22} /> : <HelpCircle size={22} />}
          </span>
          <div style={{ minWidth: 0 }}>
            <h2 id="cfm-title" style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>{title}</h2>
            <p style={{ margin: '6px 0 0', fontSize: 13.5, color: 'var(--text-2)', lineHeight: 1.55 }}>{message}</p>
          </div>
        </div>

        {reasonLabel && (
          <div style={{ marginTop: 14 }}>
            <label htmlFor="cfm-reason" style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text-2)', letterSpacing: '.05em' }}>
              {reasonLabel.toUpperCase()}{reasonRequired ? ' (REQUIRED)' : ' (OPTIONAL)'}
            </label>
            <textarea id="cfm-reason" className="input-field" rows={3} maxLength={500} autoFocus value={reason}
              onChange={(e) => setReason(e.target.value)} style={{ width: '100%', marginTop: 6, resize: 'vertical', boxSizing: 'border-box' }} />
          </div>
        )}

        {error && <div role="alert" style={{ marginTop: 12, fontSize: 13, color: 'var(--red-text)', fontWeight: 700 }}>{error}</div>}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
          <button type="button" className="btn-outline" onClick={onClose} disabled={busy} style={{ padding: '9px 18px', borderRadius: 8 }}>{cancelLabel}</button>
          <button type="submit" disabled={!canConfirm} className={danger ? 'btn-danger' : 'btn-primary'}
            style={{ padding: '9px 18px', borderRadius: 8, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {busy && <Loader2 size={14} className="spin" />} {confirmLabel}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
