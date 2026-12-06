import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { AlertBanner, InputField, GoogleButton } from '../../components/UI';
import { useFormValidation } from '../../hooks/useFormValidation';
import { validateRequired } from '../../utils/validators';
import { loadGoogleScript, requestGoogleAccessToken } from '../../api/google';
import { Lock, Mail, Radio, Network } from 'lucide-react';

export default function LoginPage() {
  const { login, loginWithGoogle, navigateTo } = useAuth();
  // Login only checks that both fields are filled (the server decides if the credentials are right)
  const f = useFormValidation(
    { username: '', password: '' },
    {
      username: (v) => validateRequired(v, 'Email or username'),
      password: (v) => validateRequired(v, 'Password'),
    }
  );
  const { username, password } = f.values;
  const [rememberDevice, setRememberDevice] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Preload Google's script so the sign-in popup opens instantly (and is not blocked)
  useEffect(() => { loadGoogleScript().catch(() => {}); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!f.validateAll()) return;
    setLoading(true);

    try {
      await login(username.trim(), password);
    } catch (err) {
      setError(err.message || 'AUTHENTICATION FAILED: Invalid credentials. Please check your credentials and try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    try {
      // Google's real account-chooser popup -> access token -> backend verifies it with Google
      const accessToken = await requestGoogleAccessToken();
      await loginWithGoogle({ access_token: accessToken });
    } catch (err) {
      setError(err.message || 'Google authentication failed.');
    }
  };

  return (
    <div className="animate-fade-in" style={{
      maxWidth: 1040,
      margin: '40px auto 60px',
      padding: '0 20px'
    }}>
      <div className="glass-card" style={{
        overflow: 'hidden',
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
        border: '1px solid var(--border)',
        borderRadius: 24,
        boxShadow: '0 20px 40px -15px rgba(15, 23, 42, 0.08)'
      }}>
        {/* Left Column: Form */}
        <div style={{ padding: '44px 38px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <span className="tactical-tag tactical-tag-dark font-mono">
              ENCRYPTED PORTAL ID-891
            </span>
            <span style={{ fontSize: 11, color: 'var(--text-3)', fontFamily: 'var(--font-mono)' }}>
              SSL 256-BIT MESH
            </span>
          </div>

          <h1 style={{ fontSize: 28, fontWeight: 800, color: 'var(--text)', marginBottom: 6, letterSpacing: '-0.02em' }}>
            Welcome Back
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-2)', marginBottom: 24 }}>
            Sign in to coordinate and access ResQLink dispatch services.
          </p>

          <AlertBanner type="error" message={error} title={error ? "AUTHENTICATION FAILED" : ""} />

          <form onSubmit={handleSubmit} noValidate>
            <InputField
              label="EMAIL ADDRESS OR USERNAME"
              type="text"
              placeholder="e.g. user@resqlink.org or username"
              required
              icon={Mail}
              {...f.bind('username')}
            />

            <InputField
              label="PASSWORD"
              type="password"
              placeholder="••••••••••••"
              required
              icon={Lock}
              {...f.bind('password')}
            />

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 22, fontSize: 13 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 7, color: 'var(--text-2)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={rememberDevice}
                  onChange={(e) => setRememberDevice(e.target.checked)}
                />
                Remember device
              </label>

              <button
                type="button"
                onClick={() => navigateTo('forgot-password')}
                style={{ background: 'none', border: 'none', color: 'var(--royal-text)', fontWeight: 600, cursor: 'pointer' }}
              >
                Forgot password?
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary"
              style={{ width: '100%', padding: '13px', fontSize: 15, marginBottom: 16 }}
            >
              {loading ? 'Authenticating...' : 'Log In →'}
            </button>

            <GoogleButton onClick={handleGoogleSignIn} text="Continue with Google" />

            <div style={{ textAlign: 'center', marginTop: 24, fontSize: 13, color: 'var(--text-2)' }}>
              Don't have an account?{' '}
              <button
                type="button"
                onClick={() => navigateTo('gateway')}
                style={{ background: 'none', border: 'none', color: 'var(--royal-text)', fontWeight: 700, cursor: 'pointer' }}
              >
                Sign Up
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: Mission Card with Rescue Photo */}
        <div style={{
          backgroundColor: 'var(--navy)',
          color: '#ffffff',
          padding: '40px 32px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundImage: 'radial-gradient(circle at 10% 20%, rgba(14, 165, 233, 0.15) 0%, transparent 40%)'
        }}>
          <div>
            <div style={{
              borderRadius: 16,
              overflow: 'hidden',
              marginBottom: 20,
              boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
              border: '1px solid rgba(255,255,255,0.1)'
            }}>
              <img      
                src="/branding/login.png"
                onError={(e) => {
                  if (!e.currentTarget.dataset.fallback) {
                    e.currentTarget.dataset.fallback = '1';
                    e.currentTarget.src = 'https://images.unsplash.com/photo-1541976590-713941681591?auto=format&fit=crop&w=700&q=80';
                  }
                }}
                alt="Emergency response team"
                style={{ width: '100%', height: 220, objectFit: 'cover', display: 'block' }}
              />
            </div>

            {/* Tactical Mission Tag */}
            <div style={{
              background: 'rgba(30, 41, 59, 0.8)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: 10,
              padding: '12px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 16
            }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#ffffff' }}>Rapid Relief Mission 04</div>
                <div style={{ fontSize: 11, color: 'var(--text-3)' }}>Active Dispatch Network</div>
              </div>
              <span className="tactical-tag tactical-tag-green" style={{ fontSize: 10, padding: '2px 8px' }}>Active</span>
            </div>

            <div style={{ display: 'flex', gap: 10, marginBottom: 18 }}>
              <div style={{
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.1)',
                padding: '8px 12px',
                borderRadius: 8,
                fontSize: 12,
                display: 'flex',
                alignItems: 'center',
                gap: 6
              }}>
                <Radio size={14} color="#8DBBF0" /> Role-Based Triage
              </div>
              <div style={{
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.1)',
                padding: '8px 12px',
                borderRadius: 8,
                fontSize: 12,
                display: 'flex',
                alignItems: 'center',
                gap: 6
              }}>
                <Network size={14} color="#5EEAD4" /> Global Mesh Ready
              </div>
            </div>
          </div>

          <p style={{ fontSize: 12, color: 'var(--text-3)', lineHeight: 1.6, borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 16 }}>
            ResQLink coordinates front-line emergency services, community relief groups, and critical resource allocations under high-velocity disaster conditions.
          </p>
        </div>
      </div>
    </div>
  );
}