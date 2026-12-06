import React, { useState } from 'react';
import { useFormValidation } from '../../hooks/useFormValidation';
import { validateEmail, validateOtp, validatePassword, validateConfirm } from '../../utils/validators';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../api/client.js';

// ── icons (inline SVG) ─────────────────────────────────────────────────────
const LockIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
    <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
  </svg>
);
const MailIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
    <polyline points="22,6 12,13 2,6"/>
  </svg>
);
const CheckIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="20 6 9 17 4 12"/>
  </svg>
);
const ArrowLeftIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>
  </svg>
);
const ShieldIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
  </svg>
);

// ── Shared input field ──────────────────────────────────────────────────────
function Field({ label, icon, type = 'text', value, onChange, onBlur, placeholder, error }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', letterSpacing: '0.03em' }}>
        {label}
      </label>
      <div style={{ position: 'relative' }}>
        <span style={{
          position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)',
          color: 'var(--text-3)', pointerEvents: 'none'
        }}>
          {icon}
        </span>
        <input
          type={type}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          style={{
            width: '100%', padding: '12px 14px 12px 44px',
            border: `1.5px solid ${error ? 'var(--border-critical)' : 'var(--border)'}`,
            borderRadius: 10, fontSize: 14, fontFamily: 'inherit',
            outline: 'none', background: 'var(--surface-2)', transition: 'border-color 0.2s',
          }}
          onFocus={e => e.target.style.borderColor = 'var(--border-critical)'}
          onBlur={e => { e.target.style.borderColor = error ? 'var(--border-critical)' : 'var(--border)'; if (onBlur) onBlur(e); }}
        />
      </div>
      {error && <span style={{ fontSize: 12, color: 'var(--red-text)' }}>{error}</span>}
    </div>
  );
}

export default function ForgotPasswordPage() {
  const { navigateTo } = useAuth();
  const [step, setStep] = useState('email'); // 'email' | 'reset' | 'done'
  // Same rules as the backend; errors show under each field
  const f = useFormValidation(
    { email: '', otp: '', newPassword: '', confirmPassword: '' },
    {
      email: validateEmail,
      otp: validateOtp,
      newPassword: (v) => validatePassword(v, 'New password'),
      confirmPassword: (v, all) => validateConfirm(v, all.newPassword),
    }
  );
  const { email, otp, newPassword, confirmPassword } = f.values;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function handleSendOTP(e) {
    e.preventDefault();
    setError('');
    // Only the email field matters in step 1
    if (validateEmail(email)) { f.bind('email').onBlur(); setError(validateEmail(email)); return; }
    setLoading(true);
    try {
      await api.forgotPassword(email.trim());
      setSuccess('OTP sent! Check your email (or terminal in dev mode).');
      setStep('reset');
    } catch (err) {
      setError(err?.data?.email?.[0] || err?.message || 'Failed to send OTP. Please check the email address.');
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    setError('');
    if (!f.validateAll()) return;
    setLoading(true);
    try {
      await api.resetPassword({ email: email.trim(), otp, new_password: newPassword, confirm_password: confirmPassword });
      setStep('done');
    } catch (err) {
      // Backend messages (wrong/expired code, weak password...) go under the matching field
      const mapped = { otp: 'otp', new_password: 'newPassword', confirm_password: 'confirmPassword' };
      const data = err?.data || {};
      const fieldData = {};
      Object.entries(mapped).forEach(([server, local]) => { if (data[server]) fieldData[local] = data[server]; });
      const general = f.applyServerErrors(fieldData);
      setError(general || (Object.keys(fieldData).length ? '' : err?.message || 'Reset failed. Please check your OTP.'));
    } finally {
      setLoading(false);
    }
  }

  // ── Layout ─────────────────────────────────────────────────────────────
  return (
    <div style={{
      minHeight: '100vh', background: 'linear-gradient(135deg, var(--navy) 0%, var(--navy-2) 50%, var(--navy) 100%)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24,
      fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif"
    }}>
      {/* Background grid pattern */}
      <div style={{
        position: 'fixed', inset: 0, opacity: 0.03,
        backgroundImage: `repeating-linear-gradient(0deg, transparent, transparent 50px, rgba(255,255,255,0.3) 50px, rgba(255,255,255,0.3) 51px),
                          repeating-linear-gradient(90deg, transparent, transparent 50px, rgba(255,255,255,0.3) 50px, rgba(255,255,255,0.3) 51px)`,
        pointerEvents: 'none'
      }} />

      <div style={{
        width: '100%', maxWidth: 440, background: 'var(--surface)', borderRadius: 20,
        padding: '40px 36px', boxShadow: '0 25px 60px rgba(0,0,0,0.4)',
        position: 'relative', zIndex: 1
      }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <span style={{
            width: 40, height: 40, background: 'linear-gradient(135deg, var(--red), var(--red-hover))',
            borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff'
          }}>
            <ShieldIcon />
          </span>
          <div>
            <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, fontWeight: 600, color: 'var(--red-text)', letterSpacing: '0.12em', textTransform: 'uppercase' }}>
              ResQLink • Security
            </div>
            <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text)', lineHeight: 1.2 }}>
              Password Recovery
            </div>
          </div>
        </div>

        {/* Step indicator */}
        <div style={{ display: 'flex', gap: 6, marginBottom: 28, marginTop: 16 }}>
          {['Email', 'Reset', 'Done'].map((s, i) => {
            const stepIdx = step === 'email' ? 0 : step === 'reset' ? 1 : 2;
            const active = i === stepIdx;
            const done = i < stepIdx;
            return (
              <div key={s} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                <div style={{
                  width: 28, height: 28, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: done ? 'var(--teal)' : active ? 'var(--red)' : 'var(--surface-3)',
                  color: (done || active) ? '#fff' : 'var(--text-3)', fontSize: 12, fontWeight: 700,
                  border: active ? '2px solid var(--border-red)' : 'none', transition: 'all 0.3s'
                }}>
                  {done ? <CheckIcon /> : i + 1}
                </div>
                <span style={{ fontSize: 11, color: active ? 'var(--red-text)' : 'var(--text-3)', fontWeight: active ? 700 : 400 }}>{s}</span>
              </div>
            );
          })}
        </div>

        {/* Error / success banner */}
        {error && (
          <div style={{
            background: 'var(--red-soft)', border: '1px solid var(--border-red)', borderRadius: 10,
            padding: '10px 14px', marginBottom: 18, fontSize: 13, color: 'var(--red-text)', fontWeight: 500
          }}>
            ⚠ {error}
          </div>
        )}
        {success && step === 'reset' && (
          <div style={{
            background: 'var(--teal-soft)', border: '1px solid var(--border-teal)', borderRadius: 10,
            padding: '10px 14px', marginBottom: 18, fontSize: 13, color: 'var(--teal-text)', fontWeight: 500
          }}>
            ✓ {success}
          </div>
        )}

        {/* ── STEP 1: Email ───────────────────────────────────────────── */}
        {step === 'email' && (
          <form onSubmit={handleSendOTP} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <p style={{ fontSize: 14, color: 'var(--text-2)', lineHeight: 1.6 }}>
              Enter the email address linked to your ResQLink account. We'll send a 6-digit recovery code.
            </p>
            <Field
              label="Email Address"
              icon={<MailIcon />}
              type="email"
              value={email}
              onChange={e => { f.setValue('email', e.target.value); setError(''); }}
              placeholder="your@email.com"
              error={error && step === 'email' ? error : ''}
            />
            <button type="submit" disabled={loading} style={{
              padding: '13px 20px', background: loading ? 'var(--text-3)' : 'linear-gradient(135deg, var(--red), var(--red-hover))',
              color: '#fff', border: 'none', borderRadius: 10, fontSize: 14, fontWeight: 700,
              cursor: loading ? 'not-allowed' : 'pointer', transition: 'all 0.2s',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8
            }}>
              {loading ? 'Sending OTP...' : 'Send Recovery Code →'}
            </button>
          </form>
        )}

        {/* ── STEP 2: OTP + New Password ──────────────────────────────── */}
        {step === 'reset' && (
          <form onSubmit={handleResetPassword} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <p style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.6 }}>
              Enter the 6-digit OTP sent to <strong style={{ color: 'var(--text)' }}>{email}</strong> and your new password.
            </p>
            {/* OTP input */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>6-Digit OTP Code</label>
              <input
                type="text"
                value={otp}
                onChange={e => { f.setValue('otp', e.target.value.replace(/\D/g, '').slice(0, 6)); setError(''); }}
                onBlur={f.bind('otp').onBlur}
                placeholder="• • • • • •"
                maxLength={6}
                style={{
                  width: '100%', padding: '12px 16px', border: `1.5px solid ${f.errors.otp ? 'var(--border-critical)' : 'var(--border)'}`, borderRadius: 10,
                  fontSize: 22, letterSpacing: '0.4em', textAlign: 'center', fontFamily: "'JetBrains Mono', monospace",
                  outline: 'none', background: 'var(--surface-2)'
                }}
                onFocus={e => e.target.style.borderColor = 'var(--border-critical)'}
              />
              {f.errors.otp && <span style={{ fontSize: 12, color: 'var(--red-text)' }}>{f.errors.otp}</span>}
            </div>
            <Field
              label="New Password"
              icon={<LockIcon />}
              type="password"
              value={newPassword}
              onChange={e => { f.setValue('newPassword', e.target.value); setError(''); }}
              onBlur={f.bind('newPassword').onBlur}
              placeholder="Min 8 chars, upper, lower, number, symbol"
              error={f.errors.newPassword}
            />
            <Field
              label="Confirm New Password"
              icon={<LockIcon />}
              type="password"
              value={confirmPassword}
              onChange={e => { f.setValue('confirmPassword', e.target.value); setError(''); }}
              onBlur={f.bind('confirmPassword').onBlur}
              placeholder="Re-enter password"
              error={f.errors.confirmPassword}
            />
            {error && (
              <div style={{ fontSize: 13, color: 'var(--red-text)', background: 'var(--red-soft)', padding: '8px 12px', borderRadius: 8 }}>
                ⚠ {error}
              </div>
            )}
            <button type="submit" disabled={loading} style={{
              padding: '13px 20px', background: loading ? 'var(--text-3)' : 'linear-gradient(135deg, var(--red), var(--red-hover))',
              color: '#fff', border: 'none', borderRadius: 10, fontSize: 14, fontWeight: 700,
              cursor: loading ? 'not-allowed' : 'pointer', transition: 'all 0.2s'
            }}>
              {loading ? 'Resetting...' : 'Reset Password →'}
            </button>
            <button type="button" onClick={() => { setError(''); f.setValue('otp', ''); api.forgotPassword(email); setSuccess('New OTP sent!'); }} style={{
              background: 'none', border: 'none', fontSize: 13, color: 'var(--red-text)', cursor: 'pointer', textDecoration: 'underline'
            }}>
              Resend OTP
            </button>
          </form>
        )}

        {/* ── STEP 3: Done ────────────────────────────────────────────── */}
        {step === 'done' && (
          <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20 }}>
            <div style={{
              width: 72, height: 72, background: 'linear-gradient(135deg, var(--teal), var(--teal))',
              borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: '#fff', boxShadow: '0 8px 24px rgba(16,185,129,0.35)'
            }}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12"/>
              </svg>
            </div>
            <div>
              <h2 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text)', marginBottom: 8 }}>Password Reset!</h2>
              <p style={{ fontSize: 14, color: 'var(--text-2)', lineHeight: 1.6 }}>
                Your ResQLink password has been successfully updated. You can now log in with your new credentials.
              </p>
            </div>
            <button onClick={() => navigateTo('login')} style={{
              padding: '13px 32px', background: 'linear-gradient(135deg, var(--red), var(--red-hover))',
              color: '#fff', border: 'none', borderRadius: 10, fontSize: 14, fontWeight: 700,
              cursor: 'pointer', width: '100%'
            }}>
              Continue to Login →
            </button>
          </div>
        )}

        {/* Back link */}
        {step !== 'done' && (
          <button onClick={() => step === 'reset' ? setStep('email') : navigateTo('login')} style={{
            display: 'flex', alignItems: 'center', gap: 6, marginTop: 24,
            background: 'none', border: 'none', fontSize: 13, color: 'var(--text-2)', cursor: 'pointer'
          }}>
            <ArrowLeftIcon /> {step === 'reset' ? 'Change email' : 'Back to Login'}
          </button>
        )}
      </div>
    </div>
  );
}