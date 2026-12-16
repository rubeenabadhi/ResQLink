import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { UserX, Info } from 'lucide-react';
import { api } from '../../api/client.js';
import { Initials, RoleChip } from './AdminParts.jsx';

const MIN_OTHER = 10;
const MAX_REASON = 500;
const OTHER = 'Other (write the reason)';
// Volunteer-accreditation-specific reasons (kept separate from BlockUserModal's
// account-suspension reasons, since the two actions mean different things:
// rejecting an application vs suspending an already-active account).
const REASONS = [
  'Could not verify identity documents',
  'Skills / experience do not match current needs',
  'Incomplete application details',
  'Suspected fake or duplicate application',
  OTHER,
];

// Confirmation modal for rejecting a pending volunteer's accreditation application.
// Mirrors BlockUserModal's pattern (preset reason + "Other", createPortal so page
// animations never trap it) so the two admin actions feel consistent.
export default function RejectVolunteerModal({ user, onClose, onDone }) {
  const [choice, setChoice] = useState('');
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const reason = choice === OTHER ? other.trim() : choice;
  const valid = choice !== '' && reason.length >= MIN_OTHER;

  const submit = async (e) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.adminRejectVolunteer(user.id, reason);
      onDone();
    } catch (err) {
      setError(err.message || 'Something went wrong.');
      setBusy(false);
    }
  };

  return createPortal(
    <div className="modal-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <form className="modal" role="dialog" aria-modal="true" aria-labelledby="rej-title" onSubmit={submit}
        style={{ maxWidth: 540, maxHeight: '92vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12 }}>
          <span style={{ width: 42, height: 42, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
            background: 'var(--red-soft)', color: 'var(--red-text)' }}>
            <UserX size={22} />
          </span>
          <div>
            <h2 id="rej-title" style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>
              Reject Volunteer Accreditation?
            </h2>
            <div style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
              Turn down the application from <b style={{ color: 'var(--text)' }}>{user.full_name}</b> ({user.display_id})?
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12, background: 'var(--surface-2)', border: '1px solid var(--border)', marginBottom: 14 }}>
          <Initials name={user.full_name} size={40} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 800, color: 'var(--text)' }}>{user.full_name}</div>
            <div style={{ fontSize: 12, color: 'var(--text-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.email}</div>
          </div>
          <RoleChip role={user.role} label={user.role_display} />
        </div>

        <label htmlFor="rej-reason" style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text-2)', letterSpacing: '.05em' }}>
          SELECT REASON FOR REJECTION (MANDATORY)
        </label>
        <select id="rej-reason" className="input-field" value={choice} autoFocus onChange={(e) => setChoice(e.target.value)}
          style={{ width: '100%', margin: '6px 0 10px', boxSizing: 'border-box' }}>
          <option value="">Choose a reason…</option>
          {REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        {choice === OTHER && (
          <>
            <textarea className="input-field" rows={3} maxLength={MAX_REASON} value={other} onChange={(e) => setOther(e.target.value)}
              aria-label="Reason" placeholder="Write why this application is being rejected…" style={{ width: '100%', resize: 'vertical', boxSizing: 'border-box' }} />
            <div style={{ fontSize: 11.5, color: 'var(--text-3)', margin: '3px 0 10px' }}>
              {other.trim().length < MIN_OTHER ? `At least ${MIN_OTHER} characters` : `${other.length}/${MAX_REASON}`}
            </div>
          </>
        )}

        <div style={{ border: '1px solid var(--border-red)', background: 'var(--red-soft)', borderRadius: 12, padding: '12px 14px', marginBottom: 16 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: '.05em', color: 'var(--red-text)', marginBottom: 6 }}>IMMEDIATE ADMINISTRATIVE EFFECTS</div>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: 'var(--text)', display: 'grid', gap: 4 }}>
            <li>The account is deactivated and cannot log in.</li>
            <li>They can be re-approved later if the issue is resolved — nothing is deleted.</li>
          </ul>
          <div style={{ display: 'flex', gap: 8, marginTop: 8, fontSize: 12, color: 'var(--text-2)' }}>
            <Info size={14} style={{ flexShrink: 0, marginTop: 1 }} />
            The reason, time and your name are saved on the account.
          </div>
        </div>

        {error && <div role="alert" style={{ color: 'var(--red-text)', fontSize: 13, fontWeight: 600, marginBottom: 10 }}>{error}</div>}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn-outline" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" disabled={!valid || busy} className="btn-danger" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <UserX size={15} />
            {busy ? 'Please wait…' : 'Confirm & Reject Application'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}