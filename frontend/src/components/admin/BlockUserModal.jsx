import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Ban, ShieldCheck, ShieldAlert, Info } from 'lucide-react';
import { api } from '../../api/client.js';
import { Initials, RoleChip } from './AdminParts.jsx';

const MIN_OTHER = 10;
const MAX_REASON = 500;
const OTHER = 'Other (write the reason)';
// Ready-made reasons. The chosen text is saved on the account as the block reason.
const REASONS = [
  'Repeated false emergency reports',
  'Abusive or threatening behaviour',
  'Fake or duplicate account',
  'Violation of volunteer safety protocol / code of conduct',
  OTHER,
];

// Pop-up used for both actions. mode="block" needs a reason (mandatory); mode="unblock" only asks to confirm.
// It is drawn on document.body (createPortal) so page animations can never trap or clip it.
export default function BlockUserModal({ user, mode = 'block', onClose, onDone }) {
  const blocking = mode === 'block';
  const [choice, setChoice] = useState('');
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const reason = choice === OTHER ? other.trim() : choice;
  const valid = !blocking || (choice !== '' && reason.length >= MIN_OTHER);

  const submit = async (e) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError('');
    try {
      if (blocking) await api.adminBlockUser(user.id, reason);
      else await api.adminUnblockUser(user.id);
      onDone();
    } catch (err) {
      setError(err.message || 'Something went wrong.');
      setBusy(false);
    }
  };

  return createPortal(
    <div className="modal-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <form className="modal" role="dialog" aria-modal="true" aria-labelledby="blk-title" onSubmit={submit}
        style={{ maxWidth: 540, maxHeight: '92vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12 }}>
          <span style={{ width: 42, height: 42, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
            background: blocking ? 'var(--red-soft)' : 'var(--green-soft)', color: blocking ? 'var(--red-text)' : 'var(--green-text)' }}>
            {blocking ? <ShieldAlert size={22} /> : <ShieldCheck size={22} />}
          </span>
          <div>
            <h2 id="blk-title" style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>
              {blocking ? 'Block User Account?' : 'Unblock User Account?'}
            </h2>
            <div style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
              {blocking ? 'Are you sure you want to suspend access for ' : 'Restore access for '}
              <b style={{ color: 'var(--text)' }}>{user.full_name}</b> ({user.display_id})?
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

        {blocking ? (
          <>
            <label htmlFor="blk-reason" style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text-2)', letterSpacing: '.05em' }}>
              SELECT REASON FOR SUSPENSION (MANDATORY)
            </label>
            <select id="blk-reason" className="input-field" value={choice} autoFocus onChange={(e) => setChoice(e.target.value)}
              style={{ width: '100%', margin: '6px 0 10px', boxSizing: 'border-box' }}>
              <option value="">Choose a reason…</option>
              {REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            {choice === OTHER && (
              <>
                <textarea className="input-field" rows={3} maxLength={MAX_REASON} value={other} onChange={(e) => setOther(e.target.value)}
                  aria-label="Reason" placeholder="Write why this account is being blocked…" style={{ width: '100%', resize: 'vertical', boxSizing: 'border-box' }} />
                <div style={{ fontSize: 11.5, color: 'var(--text-3)', margin: '3px 0 10px' }}>
                  {other.trim().length < MIN_OTHER ? `At least ${MIN_OTHER} characters` : `${other.length}/${MAX_REASON}`}
                </div>
              </>
            )}

            <div style={{ border: '1px solid var(--border-red)', background: 'var(--red-soft)', borderRadius: 12, padding: '12px 14px', marginBottom: 16 }}>
              <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: '.05em', color: 'var(--red-text)', marginBottom: 6 }}>IMMEDIATE ADMINISTRATIVE EFFECTS</div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: 'var(--text)', display: 'grid', gap: 4 }}>
                <li>The user is signed out at once and cannot log in again until unblocked.</li>
                <li>They cannot send new emergency reports or use the volunteer features.</li>
              </ul>
              <div style={{ display: 'flex', gap: 8, marginTop: 8, fontSize: 12, color: 'var(--text-2)' }}>
                <Info size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                Past emergency reports and history are kept. The reason, time and your name are saved on the account.
              </div>
            </div>
          </>
        ) : (
          <p style={{ fontSize: 13.5, color: 'var(--text-2)', margin: '0 0 16px' }}>
            {user.full_name} will be able to log in and use ResQLink again. The saved block reason will be cleared.
          </p>
        )}

        {error && <div role="alert" style={{ color: 'var(--red-text)', fontSize: 13, fontWeight: 600, marginBottom: 10 }}>{error}</div>}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn-outline" onClick={onClose} disabled={busy}>{blocking ? 'Keep Account Active' : 'Cancel'}</button>
          <button type="submit" disabled={!valid || busy} className={blocking ? 'btn-danger' : 'btn-success'} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {blocking ? <Ban size={15} /> : <ShieldCheck size={15} />}
            {busy ? 'Please wait…' : blocking ? 'Confirm & Block Account' : 'Unblock Account'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}