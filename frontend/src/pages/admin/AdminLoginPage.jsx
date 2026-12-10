import React, { useState } from 'react';
import { Lock, Mail, ArrowLeft } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { AlertBanner, InputField } from '../../components/UI.jsx';
import { useFormValidation } from '../../hooks/useFormValidation.js';
import { validateRequired } from '../../utils/validators.js';

// Separate sign-in page for administrators. It calls /accounts/admin/login/, which only accepts ADMIN accounts.
export default function AdminLoginPage() {
  const { adminLogin, navigateTo } = useAuth();
  const f = useFormValidation(
    { username: '', password: '' },
    {
      username: (v) => validateRequired(v, 'Username or email'),
      password: (v) => validateRequired(v, 'Password'),
    }
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!f.validateAll()) return;
    setLoading(true);
    try {
      await adminLogin(f.values.username.trim(), f.values.password);   // on success AuthContext opens the dashboard
    } catch (err) {
      setError(err.message || 'Sign in failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="animate-fade-in" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div style={{ width: '100%', maxWidth: 420, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, boxShadow: 'var(--shadow-lg)', overflow: 'hidden' }}>
        {/* Thin dark-to-teal bar on top of the card, like the design */}
        <div style={{ height: 5, background: 'linear-gradient(90deg, var(--navy), var(--teal), var(--navy))' }} />
        <div style={{ padding: '30px 30px 34px' }}>
          <div style={{ textAlign: 'center', marginBottom: 22 }}>
            <img src="/branding/resq-logo.png" alt="ResQLink" style={{ height: 44, width: 'auto', display: 'block' }} />
            <h1 style={{ fontSize: 26, fontWeight: 800, margin: '16px 0 4px', color: 'var(--text)', letterSpacing: '-0.02em' }}>Admin Login</h1>
            <p style={{ fontSize: 13, color: 'var(--text-2)', margin: 0 }}>Sign in to access the Admin Dashboard</p>
          </div>

          <AlertBanner type="error" message={error} title={error ? 'SIGN IN FAILED' : ''} />

          <form onSubmit={handleSubmit} noValidate>
            <InputField label="Username or Email" type="text" placeholder="admin@resqlink.org" required icon={Mail} {...f.bind('username')} />
            <InputField label="Password" type="password" placeholder="••••••••••••" required icon={Lock} {...f.bind('password')} />
            <div style={{ textAlign: 'right', margin: '-4px 0 16px' }}>
              <button type="button" onClick={() => navigateTo('forgot-password')}
                style={{ background: 'none', border: 'none', color: 'var(--teal-text)', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>
                Forgot Password?
              </button>
            </div>
            <button type="submit" disabled={loading} className="btn-primary" style={{ width: '100%', padding: 13, fontSize: 15, background: 'var(--navy)' }}>
              {loading ? 'Signing in…' : 'Sign In →'}
            </button>
          </form>
        </div>
      </div>

      <button type="button" onClick={() => navigateTo('home')}
        style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 20, background: 'none', border: 'none', color: 'var(--text-2)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
        <ArrowLeft size={14} /> Return to Citizen Portal
      </button>
    </div>
  );
}