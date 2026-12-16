import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import { AlertBanner } from '../../components/UI';
import { CheckCircle2, ArrowRight, RotateCw, Mail } from 'lucide-react';

// OTP is valid for 10 minutes on the server (accounts/utils.py). The resend button waits 60 seconds.
const OTP_VALID_SECONDS = 600;
const RESEND_WAIT_SECONDS = 60;
// 605 -> "10:05"
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export default function OTPVerifyPage() {
  const { pageParams, navigateTo, handleLoginSuccess, homeFor } = useAuth();
  const email = pageParams?.email || '';
  const role = pageParams?.role || 'CITIZEN';

  const [digits, setDigits] = useState(['', '', '', '', '', '']);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendMsg, setResendMsg] = useState('');
  const inputRefs = useRef([]);
  // Two countdowns: how long the code stays valid, and how long before "Resend" is allowed again
  const [expiresIn, setExpiresIn] = useState(OTP_VALID_SECONDS);
  const [cooldown, setCooldown] = useState(RESEND_WAIT_SECONDS);

  // Tick once per second; both counters stop at 0
  useEffect(() => {
    const timer = setInterval(() => {
      setExpiresIn((s) => (s > 0 ? s - 1 : 0));
      setCooldown((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (inputRefs.current[0]) {
      inputRefs.current[0].focus();
    }
  }, []);

  const handleChange = (index, value) => {
    // Only accept numeric single digit
    const char = value.slice(-1);
    if (char && !/^\d$/.test(char)) return;

    const newDigits = [...digits];
    newDigits[index] = char;
    setDigits(newDigits);

    // Auto-advance to next input box
    if (char && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').trim();
    if (/^\d{6}$/.test(pasted)) {
      const arr = pasted.split('');
      setDigits(arr);
      inputRefs.current[5]?.focus();
    }
  };

  const handleVerify = async (e) => {
    if (e) e.preventDefault();
    const otp = digits.join('');
    if (expiresIn === 0) {
      setError('This code has expired. Please request a new one.');
      return;
    }
    if (otp.length !== 6) {
      setError('Please enter all 6 digits of the OTP.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const res = await api.verifyEmailOTP(email, otp);
      setSuccess(true);
      setTimeout(() => {
        if (res.tokens) {
          handleLoginSuccess(res);
        } else {
          navigateTo('success');
        }
      }, 1500);
    } catch (err) {
      setError(err.message || 'Invalid or expired OTP code. Check your terminal/email.');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0) return; // too early: the button is disabled, this is just a safety check
    setResending(true);
    setResendMsg('');
    setError('');

    try {
      await api.resendOTP(email, 'REGISTRATION');
      setResendMsg('A new 6-digit OTP code has been dispatched to your email.');
      // Fresh code: restart both timers, clear the old digits and focus the first box
      setExpiresIn(OTP_VALID_SECONDS);
      setCooldown(RESEND_WAIT_SECONDS);
      setDigits(['', '', '', '', '', '']);
      inputRefs.current[0]?.focus();
    } catch (err) {
      setError(err.message || 'Failed to resend OTP.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="animate-fade-in" style={{
      maxWidth: 520,
      margin: '60px auto 80px',
      padding: '0 20px'
    }}>
      <div className="glass-card" style={{ padding: '44px 36px', textAlign: 'center', border: '1px solid var(--border)' }}>
        <div style={{
          width: 52,
          height: 52,
          borderRadius: '50%',
          backgroundColor: 'var(--royal-soft)',
          color: 'var(--royal-text)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          margin: '0 auto 18px'
        }}>
          <Mail size={24} />
        </div>

        <h1 style={{ fontSize: 24, fontWeight: 800, color: 'var(--text)', marginBottom: 8 }}>
          Verify Your Email Address
        </h1>
        <p style={{ fontSize: 13, color: 'var(--text-2)', marginBottom: 6 }}>
          Enter the 6-digit verification code sent to:
        </p>
        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', marginBottom: 24 }}>
          {email || 'your registered email'}
        </div>

        <AlertBanner type="error" message={error} />
        {resendMsg && <AlertBanner type="info" message={resendMsg} />}

        {success ? (
          <div style={{ background: 'var(--teal-soft)', border: '1px solid var(--border-teal)', borderRadius: 12, padding: '24px 18px', color: 'var(--teal-text)' }}>
            <CheckCircle2 size={36} color="var(--teal-text)" style={{ margin: '0 auto 10px', display: 'block' }} />
            <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>
              Email address verified successfully!
            </div>
            <div style={{ fontSize: 13, color: 'var(--teal-text)', marginBottom: 16 }}>
              Redirecting to your dashboard...
            </div>
            <button
              onClick={() => navigateTo(homeFor(role))}
              className="btn-success"
              style={{ width: '100%' }}
            >
              Proceed to Dashboard →
            </button>
          </div>
        ) : (
          <form onSubmit={handleVerify}>
            {/* 6 Digit Input Boxes */}
            <div
              onPaste={handlePaste}
              style={{
                display: 'flex',
                justifyContent: 'center',
                gap: 10,
                marginBottom: 28
              }}
            >
              {digits.map((digit, idx) => (
                <input
                  key={idx}
                  ref={(el) => (inputRefs.current[idx] = el)}
                  type="text"
                  inputMode="numeric"
                  maxLength={1}
                  value={digit}
                  onChange={(e) => handleChange(idx, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(idx, e)}
                  style={{
                    width: 48,
                    height: 56,
                    fontSize: 22,
                    fontWeight: 700,
                    textAlign: 'center',
                    borderRadius: 10,
                    border: '1.5px solid',
                    borderColor: digit ? 'var(--border-focus)' : 'var(--border-input)',
                    background: digit ? 'var(--royal-soft)' : 'var(--surface)',
                    color: 'var(--text)',
                    outline: 'none',
                    transition: 'all 0.15s ease'
                  }}
                />
              ))}
            </div>

            {/* Time left before the code expires */}
            <div style={{ fontSize: 13, marginBottom: 14, fontWeight: 600, color: expiresIn === 0 ? 'var(--red-text)' : expiresIn <= 60 ? 'var(--amber-text)' : 'var(--text-2)' }}>
              {expiresIn === 0 ? 'Code expired. Request a new one below.' : `Code expires in ${mmss(expiresIn)}`}
            </div>

            <button
              type="submit"
              disabled={loading || expiresIn === 0}
              className="btn-success"
              style={{ width: '100%', padding: '13px', fontSize: 15, marginBottom: 18 }}
            >
              {loading ? 'Verifying Code...' : 'Verify Email & Proceed →'}
            </button>

            <div style={{ fontSize: 13, color: 'var(--text-2)' }}>
              Didn't receive the verification code?{' '}
              <button
                type="button"
                onClick={handleResend}
                disabled={resending || cooldown > 0}
                style={{
                  background: 'none',
                  border: 'none',
                  color: cooldown > 0 ? 'var(--text-3)' : 'var(--royal-text)',
                  fontWeight: 700,
                  cursor: cooldown > 0 ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4
                }}
              >
                <RotateCw size={12} /> {resending ? 'Sending...' : cooldown > 0 ? `Resend Code in ${mmss(cooldown)}` : 'Resend Code'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}