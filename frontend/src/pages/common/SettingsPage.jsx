import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import { InputField, ErrorSummary } from '../../components/UI';
import { useFormValidation } from '../../hooks/useFormValidation';
import { validatePassword, validateConfirm, validateRequired, PASSWORD_RULES } from '../../utils/validators';
import { ShieldCheck, Lock, KeyRound, X, Check, Circle, CheckCircle2, Loader2, LogOut, Mail, User, ArrowRight, Trash2, AlertTriangle } from 'lucide-react';

const card = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 24, marginBottom: 20, boxShadow: 'var(--shadow-sm)' };
const labelStyle = { fontFamily: 'var(--font-mono)', fontSize: 11, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-3)', marginBottom: 6, display: 'block' };

function SectionHead({ icon, title, subtitle }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, paddingBottom: 14, marginBottom: 18, borderBottom: '1px solid var(--border)' }}>
      <span style={{ width: 34, height: 34, borderRadius: 9, background: 'var(--royal-soft)', color: 'var(--royal-text)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{icon}</span>
      <div>
        <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>{title}</div>
        <div style={{ fontSize: 12, color: 'var(--text-3)' }}>{subtitle}</div>
      </div>
    </div>
  );
}

// Tick list that turns green as the new password satisfies each rule
function PasswordChecklist({ password }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '6px 12px', margin: '2px 0 16px' }}>
      {PASSWORD_RULES.map((r) => {
        const ok = r.test(password || '');
        return (
          <div key={r.key} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: ok ? 'var(--teal-text)' : 'var(--text-3)', fontWeight: ok ? 700 : 500 }}>
            {ok ? <Check size={13} /> : <Circle size={11} />} {r.label}
          </div>
        );
      })}
    </div>
  );
}

// Change Password dialog. Google-only accounts (no password yet) do not need a current password.
function ChangePasswordModal({ hasPassword, onClose, onDone }) {
  const [saving, setSaving] = useState(false);
  const [topError, setTopError] = useState('');
  const f = useFormValidation(
    { current_password: '', new_password: '', confirm_password: '' },
    {
      current_password: (v) => (hasPassword ? validateRequired(v, 'Current password') : ''),
      new_password: (v, all) => {
        const msg = validatePassword(v, 'New password');
        if (msg) return msg;
        return hasPassword && v === all.current_password ? 'New password must be different from the current one.' : '';
      },
      confirm_password: (v, all) => validateConfirm(v, all.new_password),
    }
  );

  // Close with the Escape key
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !saving) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [saving, onClose]);

  const submit = async (e) => {
    e.preventDefault();
    setTopError('');
    if (!f.validateAll()) return;
    setSaving(true);
    try {
      await api.changePassword(f.values);
      onDone();
    } catch (err) {
      const general = f.applyServerErrors(err?.data);
      setTopError(general || (err?.data && Object.keys(err.data).length ? '' : err?.message || 'Could not update the password.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Change password"
      style={{ position: 'fixed', inset: 0, background: 'var(--overlay, rgba(15,23,42,0.55))', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, overflowY: 'auto' }}>
      <form onSubmit={submit} noValidate style={{ background: 'var(--surface)', borderRadius: 16, padding: '26px 28px', maxWidth: 460, width: '100%', boxShadow: 'var(--shadow-lg)', position: 'relative' }}>
        <button type="button" onClick={onClose} disabled={saving} aria-label="Close" style={{ position: 'absolute', right: 16, top: 16, background: 'none', border: 'none', color: 'var(--text-3)', cursor: 'pointer' }}>
          <X size={18} />
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>
          <Lock size={18} /> {hasPassword ? 'Change Password' : 'Set a Password'}
        </div>
        <p style={{ fontSize: 13, color: 'var(--text-2)', margin: '6px 0 18px' }}>
          {hasPassword ? 'Enter your current password and choose a secure new password.' : 'Your account uses Google sign-in. Set a password to also log in with your email.'}
        </p>

        <ErrorSummary count={f.errorCount} message={topError} />

        {hasPassword && <InputField label="CURRENT PASSWORD" type="password" placeholder="Enter current password" {...f.bind('current_password')} />}
        <InputField label="NEW PASSWORD" type="password" placeholder="Enter a strong new password" {...f.bind('new_password')} />
        <PasswordChecklist password={f.values.new_password} />
        <InputField label="CONFIRM NEW PASSWORD" type="password" placeholder="Re-enter new password" {...f.bind('confirm_password')} />

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
          <button type="button" className="btn-outline" onClick={onClose} disabled={saving} style={{ padding: '10px 18px', borderRadius: 8 }}>Cancel</button>
          <button type="submit" className="btn-success" disabled={saving} style={{ padding: '10px 18px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
            {saving ? <Loader2 className="spin" size={15} /> : <KeyRound size={15} />} Update Password
          </button>
        </div>
      </form>
    </div>
  );
}

export default function SettingsPage() {
  const { user, logout, navigateTo } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [done, setDone] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [delInput, setDelInput] = useState('');
  const [delError, setDelError] = useState('');
  const [delBusy, setDelBusy] = useState(false);
  const [accountDeleted, setAccountDeleted] = useState(false);   // success pop-up

  const confirmDeleteAccount = async (e) => {
    e.preventDefault();
    setDelError('');
    const payload = profile?.has_password ? { password: delInput } : { confirm_text: delInput };
    setDelBusy(true);
    try {
      await api.deleteAccount(payload);
      setShowDelete(false);
      setAccountDeleted(true);   // signing out happens when the user presses OK
    } catch (err) {
      setDelError(err?.data?.password?.[0] || err?.data?.confirm_text?.[0] || err?.data?.detail || err?.message || 'Could not delete account.');
    } finally {
      setDelBusy(false);
    }
  };       // "Password updated" popup

  useEffect(() => {
    api.getProfile().then(setProfile).catch(() => setLoadError('Could not load your account. Please refresh and try again.'));
  }, []);

  if (loadError) return <div style={{ padding: 80, textAlign: 'center', color: 'var(--red-text)' }}>{loadError}</div>;
  if (!profile) return <div style={{ padding: 80, textAlign: 'center', color: 'var(--text-3)' }}><Loader2 className="spin" size={26} /></div>;

  const portal = profile.role === 'VOLUNTEER' ? 'Volunteer Portal' : profile.role === 'ADMIN' ? 'Admin Portal' : 'Citizen Portal';
  const tile = { background: 'var(--royal-soft)', border: '1px solid var(--border-primary)', borderRadius: 10, padding: 16 };

  return (
    <div style={{ background: 'var(--bg)', minHeight: '70vh', padding: '28px 20px 60px' }}>
      <div style={{ maxWidth: 860, margin: '0 auto' }}>
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-3)', marginBottom: 10 }}>
          {portal} &rsaquo; <span style={{ color: 'var(--teal-text)', fontWeight: 700 }}>Account Settings</span>
        </div>
        <h1 style={{ fontSize: 30, fontWeight: 800, color: 'var(--text)', margin: 0 }}>Account Settings</h1>
        <p style={{ color: 'var(--text-2)', fontSize: 14, margin: '4px 0 22px' }}>Manage your password and account security.</p>

        {/* Password & security */}
        <div style={card}>
          <SectionHead icon={<ShieldCheck size={17} />} title="Password & Security" subtitle="Manage how you sign in to your account." />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap', background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 10, padding: '14px 16px' }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>Account Password</div>
              <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>
                {profile.has_password ? 'Update your password regularly to keep your account secure.' : 'No password set yet. You currently sign in with Google.'}
              </div>
            </div>
            <button className="btn-dark" onClick={() => setShowPw(true)} style={{ padding: '9px 16px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Lock size={14} /> {profile.has_password ? 'Change Password' : 'Set Password'}
            </button>
          </div>
        </div>

        {/* Account information (read-only) */}
        <div style={card}>
          <SectionHead icon={<User size={17} />} title="Account Information" subtitle="Your registered details. Edit them from your profile." />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
            <div style={tile}>
              <span style={labelStyle}>Registered email</span>
              <div style={{ fontWeight: 700, color: 'var(--text)', wordBreak: 'break-word' }}>{profile.email}</div>
              <div style={{ fontSize: 12, color: profile.is_email_verified ? 'var(--teal-text)' : 'var(--amber-text)', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                <Mail size={12} /> {profile.is_email_verified ? 'Verified' : 'Not verified'}
              </div>
            </div>
            <div style={tile}>
              <span style={labelStyle}>Account role</span>
              <div style={{ fontWeight: 700, color: 'var(--text)' }}>{profile.role_display}</div>
              <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 4 }}>{profile.is_verified ? 'Verified by a coordinator' : 'Pending review'}</div>
            </div>
            <div style={tile}>
              <span style={labelStyle}>Account ID</span>
              <div style={{ fontWeight: 700, color: 'var(--text)', fontFamily: 'var(--font-mono)' }}>{profile.citizen_code}</div>
              <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 4 }}>Username: {profile.username}</div>
            </div>
          </div>
          <button onClick={() => navigateTo('profile')} style={{ background: 'none', border: 'none', color: 'var(--royal-text)', fontWeight: 700, fontSize: 13, cursor: 'pointer', marginTop: 16, display: 'inline-flex', alignItems: 'center', gap: 5, padding: 0 }}>
            Go to Edit Profile <ArrowRight size={14} />
          </button>
        </div>

        {/* Sign out */}
        <div style={{ ...card, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap', marginBottom: profile.role !== 'ADMIN' ? 20 : 0 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>Sign Out of Account</div>
            <div style={{ fontSize: 12, color: 'var(--text-3)' }}>Safely log out of your ResQLink session on this device{user?.first_name ? `, ${user.first_name}` : ''}.</div>
          </div>
          <button className="btn-outline" onClick={logout} style={{ padding: '9px 16px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 6, color: 'var(--red-text)', borderColor: 'var(--border-red)' }}>
            <LogOut size={14} /> Sign Out
          </button>
        </div>

        {/* Delete account (soft delete) */}
        {profile.role !== 'ADMIN' && (
          <div style={{ ...card, borderColor: 'var(--border-red)', background: 'var(--red-soft)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap', marginBottom: 0 }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--red-text)' }}>Delete Account</div>
              <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 2 }}>
                Deactivate your account and sign out. Past emergency records are retained for coordinator safety logs.
              </div>
            </div>
            <button type="button" className="btn-danger" onClick={() => { setDelInput(''); setDelError(''); setShowDelete(true); }}
              style={{ padding: '9px 16px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Trash2 size={14} /> Delete Account
            </button>
          </div>
        )}
      </div>

      {showDelete && (
        <div role="dialog" aria-modal="true" aria-label="Delete account"
          style={{ position: 'fixed', inset: 0, background: 'var(--overlay, rgba(15,23,42,0.55))', zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <form onSubmit={confirmDeleteAccount} style={{ background: 'var(--surface)', borderRadius: 16, padding: '26px', maxWidth: 420, width: '100%', boxShadow: 'var(--shadow-lg)', border: '1px solid var(--border-red)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <span style={{ width: 38, height: 38, borderRadius: 10, background: 'var(--red-soft)', color: 'var(--red-text)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <AlertTriangle size={18} />
              </span>
              <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>Delete your account?</div>
            </div>
            <p style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.55, margin: '0 0 16px' }}>
              Your account will be deactivated immediately and you will no longer be able to sign in. Emergency history records remain preserved for safety auditing.
            </p>
            <label style={labelStyle} htmlFor="del-confirm">
              {profile.has_password ? 'Enter your current password to confirm' : 'Type DELETE to confirm'}
            </label>
            <input
              id="del-confirm"
              className="input-field"
              type={profile.has_password ? 'password' : 'text'}
              value={delInput}
              onChange={(e) => { setDelInput(e.target.value); setDelError(''); }}
              placeholder={profile.has_password ? 'Current password' : 'DELETE'}
            />
            {delError && <div style={{ fontSize: 12, color: 'var(--red-text)', marginTop: 6 }}>{delError}</div>}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
              <button type="button" className="btn-outline" onClick={() => setShowDelete(false)} disabled={delBusy} style={{ padding: '9px 14px', borderRadius: 8 }}>Cancel</button>
              <button type="submit" className="btn-danger" disabled={delBusy || !delInput.trim()} style={{ padding: '9px 16px', borderRadius: 8 }}>
                {delBusy ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Account deleted: success pop-up */}
      {accountDeleted && (
        <div role="dialog" aria-modal="true" aria-label="Account deleted"
          style={{ position: 'fixed', inset: 0, background: 'var(--overlay, rgba(15,23,42,0.55))', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ background: 'var(--surface)', borderRadius: 16, padding: '32px 30px', maxWidth: 380, width: '100%', textAlign: 'center', boxShadow: 'var(--shadow-lg)' }}>
            <div style={{ width: 58, height: 58, borderRadius: '50%', background: 'var(--teal-soft)', color: 'var(--teal-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
              <CheckCircle2 size={30} />
            </div>
            <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--text)' }}>Account Deleted</div>
            <p style={{ fontSize: 13, color: 'var(--text-2)', margin: '8px 0 20px' }}>Your account has been deleted. Thank you for being part of ResQLink.</p>
            <button className="btn-dark" onClick={logout} style={{ width: '100%', padding: '11px', borderRadius: 8 }}>OK</button>
          </div>
        </div>
      )}

      {showPw && (
        <ChangePasswordModal
          hasPassword={profile.has_password}
          onClose={() => setShowPw(false)}
          onDone={() => { setShowPw(false); setDone(true); setProfile({ ...profile, has_password: true }); }}
        />
      )}

      {/* Success popup */}
      {done && (
        <div role="dialog" aria-modal="true" aria-label="Password updated"
          style={{ position: 'fixed', inset: 0, background: 'var(--overlay, rgba(15,23,42,0.55))', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ background: 'var(--surface)', borderRadius: 16, padding: '32px 30px', maxWidth: 380, width: '100%', textAlign: 'center', boxShadow: 'var(--shadow-lg)' }}>
            <div style={{ width: 58, height: 58, borderRadius: '50%', background: 'var(--teal-soft)', color: 'var(--teal-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
              <CheckCircle2 size={30} />
            </div>
            <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--text)' }}>Password Updated</div>
            <p style={{ fontSize: 13, color: 'var(--text-2)', margin: '8px 0 20px' }}>Use your new password the next time you sign in.</p>
            <button className="btn-dark" onClick={() => setDone(false)} style={{ width: '100%', padding: '11px', borderRadius: 8 }}>Done</button>
          </div>
        </div>
      )}
    </div>
  );
}