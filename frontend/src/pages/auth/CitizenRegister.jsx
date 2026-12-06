import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import { InputField, AlertBanner, GoogleButton, ErrorSummary } from '../../components/UI';
import { useFormValidation } from '../../hooks/useFormValidation';
import {
  validateName, validateUsername, validateEmail, validatePhone, validatePlace,
  validateAddress, validatePassword, validateConfirm, sanitizePhone
} from '../../utils/validators';
import { loadGoogleScript, requestGoogleAccessToken } from '../../api/google';
import { User, Mail, Phone, Lock, MapPin, Heart } from 'lucide-react';

export default function CitizenRegister() {
  const { navigateTo, loginWithGoogle } = useAuth();
  // Rules for every field (same rules as the backend); errors show under each field
  const f = useFormValidation(
    {
      first_name: '', last_name: '', username: '', email: '', phone_number: '', city: '', address: '',
      emergency_contact_name: '', emergency_contact_phone: '', password: '', confirm_password: ''
    },
    {
      first_name: (v) => validateName(v, 'First name'),
      last_name: (v) => validateName(v, 'Last name', { min: 1 }),
      username: validateUsername,
      email: validateEmail,
      phone_number: (v) => validatePhone(v, 'Phone number'),
      city: (v) => validatePlace(v, 'City'),
      address: (v) => validateAddress(v, 'Address'),
      emergency_contact_name: (v) => validateName(v, 'Contact name', { required: false }),
      emergency_contact_phone: (v, all) => {
        const msg = validatePhone(v, 'Contact phone', { required: false });
        if (msg) return msg;
        if (!v && all.emergency_contact_name) return 'Contact phone is required when a contact name is given.';
        return '';
      },
      password: (v) => validatePassword(v),
      confirm_password: (v, all) => validateConfirm(v, all.password),
    }
  );
  const formData = f.values;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Preload Google's script so the sign-in popup opens instantly (and is not blocked)
  useEffect(() => { loadGoogleScript().catch(() => {}); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    // Stop here (and show the errors under the fields) if anything is invalid
    if (!f.validateAll()) return;

    setLoading(true);
    try {
      await api.registerCitizen(formData);
      // Navigate to OTP verification with user's email
      navigateTo('otp-verify', { email: formData.email, role: 'CITIZEN' });
    } catch (err) {
      // Backend field errors go under their fields; anything else goes in the top box
      const general = f.applyServerErrors(err.data);
      setError(general || (err.data && Object.keys(err.data).length ? '' : err.message || 'Registration failed. Please check your inputs.'));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleRegister = async () => {
    setError('');
    try {
      const accessToken = await requestGoogleAccessToken();
      await loginWithGoogle({ access_token: accessToken });
      navigateTo('success', { message: 'Your Citizen account has been verified via Google.' });
    } catch (err) {
      setError(err.message || 'Google registration failed.');
    }
  };

  return (
    <div className="animate-fade-in" style={{ maxWidth: 740, margin: '40px auto 60px', padding: '0 20px' }}>
      <div className="glass-card" style={{ padding: '40px 36px', border: '1px solid var(--border)' }}>
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <span className="tactical-tag tactical-tag-green" style={{ marginBottom: 10 }}>
            TIER 01 • CIVILIAN ENROLLMENT
          </span>
          <h1 style={{ fontSize: 26, fontWeight: 800, color: 'var(--text)', marginBottom: 6 }}>
            Create Citizen Account
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-2)' }}>
            Join our community grid and make emergency assistance accessible to everyone.
          </p>
        </div>

        <GoogleButton onClick={handleGoogleRegister} text="Instant Sign up with Google" />

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '22px 0' }}>
          <div style={{ flex: 1, height: 1, backgroundColor: 'var(--border)' }}></div>
          <span style={{ fontSize: 12, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>or register with email</span>
          <div style={{ flex: 1, height: 1, backgroundColor: 'var(--border)' }}></div>
        </div>

        <AlertBanner type="error" message={error} />
        <ErrorSummary count={f.errorCount} />

        <form onSubmit={handleSubmit} noValidate>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
            <InputField
              label="FIRST NAME"
              placeholder="e.g. Rahul"
              required
              {...f.bind('first_name')}
            />
            <InputField
              label="LAST NAME"
              placeholder="e.g. Nair"
              required
              {...f.bind('last_name')}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
            <InputField
              label="USERNAME"
              placeholder="e.g. rahul_nair"
              required
              icon={User}
              {...f.bind('username')}
            />
            <InputField
              label="EMAIL ADDRESS"
              type="email"
              placeholder="rahul@example.com"
              required
              icon={Mail}
              {...f.bind('email')}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
            <InputField
              label="PHONE NUMBER"
              type="tel"
              placeholder="+91 98765 43210"
              required
              icon={Phone}
              {...f.bind('phone_number', sanitizePhone)}
            />
            <InputField
              label="CITY / LOCALITY"
              placeholder="e.g. Kochi, Ernakulam"
              required
              icon={MapPin}
              {...f.bind('city')}
            />
          </div>

          <InputField
            label="RESIDENTIAL ADDRESS"
            placeholder="House/Building name, street, ward number"
            {...f.bind('address')}
          />

          <div style={{ background: 'var(--surface-2)', padding: 18, borderRadius: 12, border: '1px solid var(--border)', marginBottom: 18 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Heart size={16} color="var(--red-text)" /> Emergency Contact Person
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
              <InputField
                label="CONTACT NAME"
                placeholder="Relative / Neighbor name"
                {...f.bind('emergency_contact_name')}
              />
              <InputField
                label="CONTACT PHONE"
                type="tel"
                placeholder="+91 98765 00000"
                {...f.bind('emergency_contact_phone', sanitizePhone)}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
            <InputField
              label="PASSWORD (MIN. 8 CHARS)"
              type="password"
              placeholder="••••••••••••"
              required
              icon={Lock}
              {...f.bind('password')}
            />
            <InputField
              label="CONFIRM PASSWORD"
              type="password"
              placeholder="••••••••••••"
              required
              icon={Lock}
              {...f.bind('confirm_password')}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary"
            style={{ width: '100%', padding: '13px', fontSize: 15, marginTop: 8 }}
          >
            {loading ? 'Creating Account & Sending OTP...' : 'Register as Citizen →'}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: 22, fontSize: 13, color: 'var(--text-2)' }}>
          Already have an account?{' '}
          <button
            type="button"
            onClick={() => navigateTo('login')}
            style={{ background: 'none', border: 'none', color: 'var(--royal-text)', fontWeight: 700, cursor: 'pointer' }}
          >
            Log in
          </button>
        </div>
      </div>
    </div>
  );
}