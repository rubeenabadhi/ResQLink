import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import { InputField, AlertBanner, ErrorSummary, MultiSelectDropdown } from '../../components/UI';
import { useFormValidation } from '../../hooks/useFormValidation';
import {
  validateName, validateUsername, validateEmail, validatePhone, validatePlace,
  validatePassword, validateConfirm, sanitizePhone
} from '../../utils/validators';
import { User, Mail, Phone, Lock, MapPin, CheckSquare, Square } from 'lucide-react';

export default function VolunteerRegister() {
  const { navigateTo } = useAuth();
  // Rules for every field (same rules as the backend); errors show under each field
  const f = useFormValidation(
    {
      first_name: '', last_name: '', username: '', email: '', phone_number: '', city: '', address: '',
      skills: 'Water Rescue, First Aid', vehicle_type: '', experience_notes: '',
      password: '', confirm_password: ''
    },
    {
      first_name: (v) => validateName(v, 'First name'),
      last_name: (v) => validateName(v, 'Last name', { min: 1 }),
      username: validateUsername,
      email: validateEmail,
      phone_number: (v) => validatePhone(v, 'Phone number'),
      city: (v) => validatePlace(v, 'City'),
      skills: (v) => ((v || '').trim() ? '' : 'Please select at least one skill.'),
      experience_notes: (v) => ((v || '').length > 1000 ? 'Notes can be at most 1000 characters.' : ''),
      password: (v) => validatePassword(v),
      confirm_password: (v, all) => validateConfirm(v, all.password),
    }
  );
  const formData = f.values;
  const setFormData = (next) => f.setValues(next);

  const availableSkills = [
    'Medical / Paramedic',
    'Water Rescue & Swimming',
    'First Aid & CPR',
    'Off-road 4x4 Driving',
    'Boat Navigation',
    'Disaster Logistics',
    'Search & Extrication'
  ];

  // 'None' is no longer a tick-box: an empty selection already means no vehicle
  const vehicleOptions = ['Two-Wheeler', '4x4 Off-Road Jeep', 'Rescue Boat', 'Car / Van', 'Ambulance'];

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const toggleSkill = (skill) => {
    let currentSkills = formData.skills ? formData.skills.split(', ').filter(Boolean) : [];
    if (currentSkills.includes(skill)) {
      currentSkills = currentSkills.filter(s => s !== skill);
    } else {
      currentSkills.push(skill);
    }
    setFormData({ ...formData, skills: currentSkills.join(', ') });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!f.validateAll()) return;

    setLoading(true);
    try {
      await api.registerVolunteer(formData);
      navigateTo('otp-verify', { email: formData.email, role: 'VOLUNTEER' });
    } catch (err) {
      const general = f.applyServerErrors(err.data);
      setError(general || (err.data && Object.keys(err.data).length ? '' : err.message || 'Volunteer registration failed.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="animate-fade-in" style={{ maxWidth: 760, margin: '40px auto 60px', padding: '0 20px' }}>
      <div className="glass-card" style={{ padding: '40px 36px', border: '1px solid var(--border)' }}>
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <span className="tactical-tag tactical-tag-dark" style={{ marginBottom: 10 }}>
            TIER 02 • ACTIVE OPS ENROLLMENT
          </span>
          <h1 style={{ fontSize: 26, fontWeight: 800, color: 'var(--text)', marginBottom: 6 }}>
            Enroll as Volunteer Responder
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-2)' }}>
            Provide immediate field relief, deploy medical skills, and assist coordinated evacuations.
          </p>
        </div>

        <AlertBanner type="error" message={error} />
        <ErrorSummary count={f.errorCount} />

        <form onSubmit={handleSubmit} noValidate>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
            <InputField
              label="FIRST NAME"
              placeholder="e.g. Vineeth"
              required
              {...f.bind('first_name')}
            />
            <InputField
              label="LAST NAME"
              placeholder="e.g. S"
              required
              {...f.bind('last_name')}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
            <InputField
              label="USERNAME"
              placeholder="e.g. vineeth_rescue"
              required
              icon={User}
              {...f.bind('username')}
            />
            <InputField
              label="OFFICIAL EMAIL"
              type="email"
              placeholder="vineeth@example.com"
              required
              icon={Mail}
              {...f.bind('email')}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
            <InputField
              label="CONTACT PHONE (WHATSAPP/CALL)"
              type="tel"
              placeholder="+91 98470 00000"
              required
              icon={Phone}
              {...f.bind('phone_number', sanitizePhone)}
            />
            <InputField
              label="OPERATIONAL BASE / CITY"
              placeholder="e.g. Aluva, Ernakulam"
              required
              icon={MapPin}
              {...f.bind('city')}
            />
          </div>

          {/* Skill Selection Pills */}
          <div style={{ marginBottom: 20 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>
              SPECIALIZATIONS & RESCUE SKILLS <span style={{ color: 'var(--red-text)' }}>*</span>
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {availableSkills.map((s) => {
                const isSelected = formData.skills.includes(s);
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => toggleSkill(s)}
                    style={{
                      background: isSelected ? 'var(--royal)' : 'var(--surface-3)',
                      color: isSelected ? '#ffffff' : 'var(--text)',
                      border: '1px solid',
                      borderColor: isSelected ? 'var(--border-focus)' : 'var(--border-input)',
                      borderRadius: 8,
                      padding: '7px 12px',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6
                    }}
                  >
                    {isSelected ? <CheckSquare size={14} /> : <Square size={14} />}
                    {s}
                  </button>
                );
              })}
            </div>
            {f.errors.skills && <div role="alert" style={{ fontSize: 12, color: 'var(--red-text)', marginTop: 6 }}>{f.errors.skills}</div>}
          </div>

          {/* A volunteer can be reached by more than one vehicle (a person or a small group),
              so this is a checkbox dropdown, not a single-choice one */}
          <div style={{ marginBottom: 18 }}>
            <MultiSelectDropdown
              label="DEPLOYABLE VEHICLE CAPACITY"
              placeholder="Select the vehicle(s) you can respond with..."
              options={vehicleOptions}
              value={formData.vehicle_type}
              onChange={(next) => f.setValue('vehicle_type', next)}
            />
          </div>

          <InputField
            label="RESCUE EXPERIENCE / PHYSICAL READINESS NOTES"
            placeholder="Tell us about your prior emergency experience, equipment, or physical fitness..."
            {...f.bind('experience_notes')}
          />

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
            <InputField
              label="PASSWORD"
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

          <div style={{ background: 'var(--royal-soft)', padding: '12px 16px', borderRadius: 10, border: '1px solid var(--border-primary)', fontSize: 12, color: 'var(--royal-text)', marginBottom: 20 }}>
            ℹ️ <strong>Protocol Notice:</strong> Volunteer accounts are placed in verification pending status until regional coordinators audit credentials.
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-dark"
            style={{ width: '100%', padding: '13px', fontSize: 15 }}
          >
            {loading ? 'Creating Volunteer Account & Sending OTP...' : 'Register as Volunteer Responder →'}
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