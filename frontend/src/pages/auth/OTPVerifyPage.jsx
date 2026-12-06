import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import { AlertBanner } from '../../components/UI';
import { CheckCircle2, ArrowRight, RotateCw, Mail } from 'lucide-react';

export default function OTPVerifyPage() {
  const { pageParams, navigateTo, handleLoginSuccess } = useAuth();
  const email = pageParams?.email || '';
  const role = pageParams?.role || 'CITIZEN';

  const [digits, setDigits] = useState(['', '', '', '', '', '']);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendMsg, setResendMsg] = useState('');
  const inputRefs = useRef([]);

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
    setResending(true);
    setResendMsg('');
    setError('');

    try {
      await api.resendOTP(email, 'REGISTRATION');
      setResendMsg('A new 6-digit OTP code has been dispatched to your email.');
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
              onClick={() => navigateTo('dashboard')}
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

            <button
              type="submit"
              disabled={loading}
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
                disabled={resending}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--royal-text)',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4
                }}
              >
                <RotateCw size={12} /> {resending ? 'Sending...' : 'Resend Code'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}