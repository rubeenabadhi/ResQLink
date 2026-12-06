import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import Avatar from '../../components/Avatar';
import { ErrorSummary } from '../../components/UI';
import { useFormValidation } from '../../hooks/useFormValidation';
import {
  validateName, validatePlace, validatePhone, validateAddress, validatePincode, validateDob,
  sanitizePhone, normalizePhone
} from '../../utils/validators';
import {
  User, MapPin, ShieldCheck, Pencil, Save, X, CheckCircle2, Loader2, Camera, Trash2,
  Mail, AlertTriangle, HeartHandshake, Settings, AlertCircle
} from 'lucide-react';

// ── Small style helpers (design tokens come from index.css) ──────────────────
const card = {
  background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14,
  padding: 24, marginBottom: 20, boxShadow: 'var(--shadow-sm)'
};
const labelStyle = {
  fontFamily: 'var(--font-mono)', fontSize: 11, fontWeight: 600, letterSpacing: '0.06em',
  textTransform: 'uppercase', color: 'var(--text-3)', marginBottom: 6, display: 'block'
};
const valueStyle = { fontSize: 15, fontWeight: 600, color: 'var(--text)', wordBreak: 'break-word' };
const grid = (min) => ({ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))`, gap: 22 });

const MAX_AVATAR_MB = 2;

// "12 August 2024"; empty values show an em dash
const fmtDate = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d) ? '—' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
};
// 9845012345 -> +91 98450 12345
const fmtPhone = (p) => {
  const d = normalizePhone(p || '');
  return /^\d{10}$/.test(d) ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : (p || '');
};

// Section header used by every card: icon tile + title + subtitle
function SectionHead({ icon, title, subtitle }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, paddingBottom: 16, marginBottom: 20, borderBottom: '1px solid var(--border)' }}>
      <span style={{ width: 34, height: 34, borderRadius: 9, background: 'var(--royal-soft)', color: 'var(--royal-text)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {icon}
      </span>
      <div>
        <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>{title}</div>
        <div style={{ fontSize: 12, color: 'var(--text-3)' }}>{subtitle}</div>
      </div>
    </div>
  );
}

// One field: plain text in view mode, an input in edit mode. The error shows right under the input.
function Field({ label, value, editing, bindProps, type = 'text', placeholder, multiline, badge, note, required }) {
  const err = bindProps?.error;
  const inputStyle = err ? { borderColor: 'var(--border-critical)', boxShadow: '0 0 0 3px var(--red-soft)' } : undefined;
  return (
    <div>
      <span style={{ ...labelStyle, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>{label}{editing && required && <span style={{ color: 'var(--red-text)' }}> *</span>}</span>{badge}
      </span>
      {editing && bindProps ? (
        <>
          {multiline ? (
            <textarea className="input-field" rows={3} placeholder={placeholder} style={inputStyle}
              value={bindProps.value} onChange={bindProps.onChange} onBlur={bindProps.onBlur} aria-invalid={!!err} />
          ) : (
            <input className="input-field" type={type} placeholder={placeholder} style={inputStyle}
              value={bindProps.value} onChange={bindProps.onChange} onBlur={bindProps.onBlur} aria-invalid={!!err}
              max={type === 'date' ? new Date().toISOString().slice(0, 10) : undefined} />
          )}
          {err && (
            <div role="alert" style={{ color: 'var(--red-text)', fontSize: 12, marginTop: 5, display: 'flex', gap: 5, alignItems: 'flex-start' }}>
              <AlertCircle size={13} style={{ marginTop: 1, flexShrink: 0 }} /> <span>{err}</span>
            </div>
          )}
        </>
      ) : (
        <>
          <div style={valueStyle}>{value || '—'}</div>
          {editing && note && <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 4 }}>{note}</div>}
        </>
      )}
    </div>
  );
}

export default function ProfilePage() {
  const { user, setUser, navigateTo } = useAuth();
  const [profile, setProfile] = useState(null);      // data loaded from the backend
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [editing, setEditing] = useState(false);     // false = view mode, true = edit mode
  const [saving, setSaving] = useState(false);
  const [topError, setTopError] = useState('');      // general error shown in the box at the top
  const [showSuccess, setShowSuccess] = useState(false);  // the "Profile Updated Successfully" popup
  const [photo, setPhoto] = useState({ file: null, preview: null, remove: false, error: '' }); // pending photo change
  const [avatarVersion, setAvatarVersion] = useState(0); // bump to reload the saved picture
  const fileRef = useRef(null);
  const topRef = useRef(null);

  // Every editable field with the same rules the backend uses
  const f = useFormValidation(
    {
      first_name: '', last_name: '', phone_number: '', date_of_birth: '', address: '', city: '',
      district: '', state: '', pincode: '', emergency_contact_name: '', emergency_contact_phone: ''
    },
    {
      first_name: (v) => validateName(v, 'First name'),
      last_name: (v) => validateName(v, 'Last name', { required: false, min: 1 }),
      phone_number: (v) => validatePhone(v, 'Phone number'),
      date_of_birth: validateDob,
      address: (v) => validateAddress(v, 'Address'),
      city: (v) => validatePlace(v, 'City', { required: false }),
      district: (v) => validatePlace(v, 'District', { required: false }),
      state: (v) => validatePlace(v, 'State', { required: false }),
      pincode: (v) => validatePincode(v),
      emergency_contact_name: (v) => validateName(v, 'Contact name', { required: false }),
      emergency_contact_phone: (v, all) => {
        const msg = validatePhone(v, 'Contact phone', { required: false });
        if (msg) return msg;
        return !v && all.emergency_contact_name ? 'Contact phone is required when a contact name is given.' : '';
      },
    }
  );

  // Load the profile from the backend once when the page opens
  useEffect(() => {
    api.getProfile()
      .then(setProfile)
      .catch(() => setLoadError('Could not load your profile. Please refresh and try again.'))
      .finally(() => setLoading(false));
  }, []);

  // Release the temporary preview image from memory when it changes or the page closes
  useEffect(() => () => { if (photo.preview) URL.revokeObjectURL(photo.preview); }, [photo.preview]);

  const scrollTop = () => topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  // Switch to edit mode: copy the saved values into the form
  const startEdit = () => {
    f.reset({
      first_name: profile.first_name || '', last_name: profile.last_name || '',
      phone_number: profile.phone_number || '', date_of_birth: profile.date_of_birth || '',
      address: profile.address || '', city: profile.city || '', district: profile.district || '',
      state: profile.state || '', pincode: profile.pincode || '',
      emergency_contact_name: profile.emergency_contact_name || '',
      emergency_contact_phone: profile.emergency_contact_phone || '',
    });
    setPhoto({ file: null, preview: null, remove: false, error: '' });
    setTopError(''); setEditing(true);
  };

  const cancelEdit = () => { setEditing(false); setTopError(''); setPhoto({ file: null, preview: null, remove: false, error: '' }); };

  // A photo was chosen: check type and size right away and show a preview
  const onPickPhoto = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';                                  // allow choosing the same file again
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      return setPhoto((p) => ({ ...p, error: 'Only JPG, PNG or WEBP photos are allowed.' }));
    }
    if (file.size > MAX_AVATAR_MB * 1024 * 1024) {
      return setPhoto((p) => ({ ...p, error: `Photo must be smaller than ${MAX_AVATAR_MB} MB.` }));
    }
    setPhoto({ file, preview: URL.createObjectURL(file), remove: false, error: '' });
  };

  // Save: validate -> upload/remove photo -> send the fields -> show the success popup
  const save = async () => {
    setTopError('');
    if (!f.validateAll()) { scrollTop(); return; }
    setSaving(true);
    try {
      let has_avatar = profile.has_avatar;
      if (photo.file) { await api.uploadAvatar(photo.file); has_avatar = true; }
      else if (photo.remove && profile.has_avatar) { await api.deleteAvatar(); has_avatar = false; }

      const payload = { ...f.values, phone_number: normalizePhone(f.values.phone_number), date_of_birth: f.values.date_of_birth || null };
      payload.emergency_contact_phone = normalizePhone(payload.emergency_contact_phone);
      const res = await api.updateProfile(payload);
      const saved = { ...res.user, has_avatar };
      setProfile(saved);
      if (photo.file || photo.remove) setAvatarVersion((n) => n + 1);

      // Keep the navbar name/picture in sync with the saved profile (and survive a refresh)
      const merged = { ...user, first_name: saved.first_name, last_name: saved.last_name, has_avatar, avatar_v: Date.now() };
      setUser(merged);
      localStorage.setItem('resqlink_user', JSON.stringify(merged));

      setEditing(false); setPhoto({ file: null, preview: null, remove: false, error: '' });
      setShowSuccess(true);
    } catch (e) {
      // Backend field errors go under their fields; the avatar error goes under the photo; the rest in the top box
      const data = e?.data || {};
      if (data.avatar) setPhoto((p) => ({ ...p, error: [].concat(data.avatar)[0] }));
      const general = f.applyServerErrors(data);
      setTopError(general || (Object.keys(data).length ? 'The server rejected some of the values.' : 'Could not save. Please check your connection and try again.'));
      scrollTop();
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div style={{ padding: 80, textAlign: 'center', color: 'var(--text-3)' }}><Loader2 className="spin" size={26} /></div>;
  }
  if (loadError || !profile) {
    return <div style={{ padding: 80, textAlign: 'center', color: 'var(--red-text)' }}>{loadError}</div>;
  }

  const fullName = [profile.first_name, profile.last_name].filter(Boolean).join(' ') || profile.username;
  const portal = profile.role === 'VOLUNTEER' ? 'Volunteer Portal' : profile.role === 'ADMIN' ? 'Admin Portal' : 'Citizen Portal';
  const place = [profile.district, profile.state].filter(Boolean).join(', ');
  const badge = profile.is_verified ? 'VERIFIED' : profile.is_email_verified ? 'EMAIL VERIFIED' : 'UNVERIFIED';
  const verifiedPill = (
    <span className="badge badge-teal" style={{ fontSize: 10, padding: '2px 8px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <CheckCircle2 size={11} /> Verified
    </span>
  );
  // The picture to show in the big avatar: pending preview > nothing (if marked removed) > saved picture
  const avatarSrc = editing ? (photo.preview || (photo.remove ? null : undefined)) : undefined;
  const showPhotoRemove = editing && !photo.remove && (photo.preview || profile.has_avatar);

  return (
    <div style={{ background: 'var(--bg)', minHeight: '70vh', padding: '28px 20px 60px' }}>
      <div ref={topRef} style={{ maxWidth: 860, margin: '0 auto', scrollMarginTop: 90 }}>

        {/* Breadcrumb + title + actions */}
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-3)', marginBottom: 10 }}>
          {portal} &rsaquo; <span style={{ color: 'var(--teal-text)', fontWeight: 700 }}>My Profile</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap', marginBottom: 22 }}>
          <div>
            <h1 style={{ fontSize: 30, fontWeight: 800, color: 'var(--text)', margin: 0 }}>My Profile</h1>
            <p style={{ color: 'var(--text-2)', fontSize: 14, margin: '4px 0 0' }}>
              {editing ? 'Editing your personal details and contact preferences.' : 'Manage your personal information and account details.'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {editing ? (
              <>
                <button className="btn-outline" onClick={cancelEdit} disabled={saving} style={{ padding: '10px 18px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <X size={15} /> Cancel
                </button>
                <button className="btn-success" onClick={save} disabled={saving} style={{ padding: '10px 18px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                  {saving ? <Loader2 className="spin" size={15} /> : <Save size={15} />} Save Changes
                </button>
              </>
            ) : (
              <>
                <button className="btn-dark" onClick={() => navigateTo('settings')} style={{ padding: '10px 18px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Settings size={15} /> Settings
                </button>
                <button className="btn-primary" onClick={startEdit} style={{ padding: '10px 18px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Pencil size={15} /> Edit Profile
                </button>
              </>
            )}
          </div>
        </div>

        {/* Small error box at the top: how many fields are wrong, or a general error from the server */}
        {editing && <ErrorSummary count={f.errorCount + (photo.error ? 1 : 0)} message={topError} title="Unable to save profile changes" />}

        {/* Identity header card: avatar (with photo controls in edit mode), name, badge, ID */}
        <div style={{ ...card, display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
          <div style={{ position: 'relative' }}>
            <Avatar user={profile} size={84} ring version={avatarVersion} src={avatarSrc} fontSize={28} />
            {editing && (
              <button type="button" onClick={() => fileRef.current?.click()} title="Change photo" aria-label="Change photo"
                style={{ position: 'absolute', right: -4, bottom: -4, width: 30, height: 30, borderRadius: '50%', border: '2px solid var(--surface)', background: 'var(--teal)', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Camera size={14} />
              </button>
            )}
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={onPickPhoto} style={{ display: 'none' }} />
          </div>
          <div style={{ flex: 1, minWidth: 200 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 22, fontWeight: 800, color: 'var(--text)' }}>{fullName}</span>
              <span className="badge badge-teal" style={{ fontSize: 10, padding: '3px 9px', borderRadius: 999 }}>{badge}</span>
            </div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 8, fontSize: 12, color: 'var(--text-2)' }}>
              <span style={{ fontFamily: 'var(--font-mono)', background: 'var(--royal-soft)', color: 'var(--royal-text)', padding: '2px 8px', borderRadius: 6 }}>
                #{profile.citizen_code}
              </span>
              {place && <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><MapPin size={13} /> {place}</span>}
            </div>
            {editing && (
              <div style={{ marginTop: 12 }}>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button type="button" className="btn-outline" onClick={() => fileRef.current?.click()} style={{ padding: '6px 12px', borderRadius: 8, fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Camera size={13} /> {photo.preview || profile.has_avatar ? 'Change photo' : 'Add photo'}
                  </button>
                  {showPhotoRemove && (
                    <button type="button" onClick={() => setPhoto({ file: null, preview: null, remove: true, error: '' })}
                      style={{ background: 'none', border: 'none', color: 'var(--red-text)', cursor: 'pointer', fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Trash2 size={13} /> Remove
                    </button>
                  )}
                  <span style={{ fontSize: 11, color: 'var(--text-3)' }}>JPG, PNG or WEBP, up to {MAX_AVATAR_MB} MB</span>
                </div>
                {photo.error && (
                  <div role="alert" style={{ color: 'var(--red-text)', fontSize: 12, marginTop: 6, display: 'flex', gap: 5 }}>
                    <AlertCircle size={13} style={{ marginTop: 1 }} /> {photo.error}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Personal information */}
        <div style={card}>
          <SectionHead icon={<User size={17} />} title="Personal Information" subtitle="Primary details used by relief personnel and responders." />
          <div style={grid(240)}>
            {editing ? (
              <>
                <Field label="First name" editing required bindProps={f.bind('first_name')} placeholder="e.g. Rahul" />
                <Field label="Last name" editing bindProps={f.bind('last_name')} placeholder="e.g. Menon" />
              </>
            ) : (
              <Field label="Full name" value={fullName} />
            )}
            <Field label="Email address" value={profile.email} editing={editing} badge={profile.is_email_verified ? verifiedPill : null}
              note="Email cannot be changed here." />
            <Field label="Phone number" value={fmtPhone(profile.phone_number)} editing={editing} required bindProps={f.bind('phone_number', sanitizePhone)} placeholder="10-digit mobile number" />
            <Field label="Date of birth (optional)" value={fmtDate(profile.date_of_birth)} editing={editing} type="date" bindProps={f.bind('date_of_birth')} />
          </div>
        </div>

        {/* Address */}
        <div style={card}>
          <SectionHead icon={<MapPin size={17} />} title="Address Information" subtitle="Default location for emergency auto-fill and zone mapping." />
          <div style={{ marginBottom: 22 }}>
            <Field label="House / street address" value={profile.address} editing={editing} multiline bindProps={f.bind('address')} placeholder="House / building name, street, ward" />
          </div>
          <div style={grid(180)}>
            <Field label="City / town" value={profile.city} editing={editing} bindProps={f.bind('city')} placeholder="e.g. Kochi" />
            <Field label="District" value={profile.district} editing={editing} bindProps={f.bind('district')} placeholder="e.g. Ernakulam" />
            <Field label="State" value={profile.state} editing={editing} bindProps={f.bind('state')} placeholder="e.g. Kerala" />
            <Field label="PIN code" value={profile.pincode} editing={editing} bindProps={f.bind('pincode')} placeholder="6 digits" />
          </div>
        </div>

        {/* Emergency contact */}
        <div style={card}>
          <SectionHead icon={<HeartHandshake size={17} />} title="Emergency Contact" subtitle="Someone we can reach if we cannot reach you." />
          <div style={grid(240)}>
            <Field label="Contact name" value={profile.emergency_contact_name} editing={editing} bindProps={f.bind('emergency_contact_name')} />
            <Field label="Contact phone" value={fmtPhone(profile.emergency_contact_phone)} editing={editing} bindProps={f.bind('emergency_contact_phone', sanitizePhone)} placeholder="10-digit mobile number" />
          </div>
        </div>

        {/* Account information (read-only, set by the system) */}
        <div style={card}>
          <SectionHead icon={<ShieldCheck size={17} />} title="Account Information" subtitle="Your account status on the platform." />
          <div style={grid(220)}>
            {[
              { icon: <User size={14} />, label: 'Member since', value: fmtDate(profile.created_at), note: `Username: ${profile.username}` },
              { icon: <Mail size={14} />, label: 'Email verification', value: profile.is_email_verified ? 'Verified' : 'Not verified', note: profile.is_email_verified ? 'Email alerts enabled' : 'Verify your email to get alerts' },
              { icon: <ShieldCheck size={14} />, label: 'Account review', value: profile.is_verified ? 'Verified' : 'Pending review', note: profile.is_verified ? 'Confirmed by a coordinator' : 'A coordinator may verify your account' },
            ].map((t) => (
              <div key={t.label} style={{ background: 'var(--royal-soft)', border: '1px solid var(--border-primary)', borderRadius: 10, padding: 16 }}>
                <div style={{ ...labelStyle, display: 'flex', gap: 6, alignItems: 'center' }}>{t.icon}{t.label}</div>
                <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)' }}>{t.value}</div>
                <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>{t.note}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom action bar while editing (so the user does not have to scroll back up) */}
        {editing ? (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button className="btn-outline" onClick={cancelEdit} disabled={saving} style={{ padding: '10px 18px', borderRadius: 8 }}>Cancel</button>
            <button className="btn-success" onClick={save} disabled={saving} style={{ padding: '10px 18px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
              {saving ? <Loader2 className="spin" size={15} /> : <Save size={15} />} Save Changes
            </button>
          </div>
        ) : (
          profile.role === 'CITIZEN' && (
            <button className="btn-outline" onClick={() => navigateTo('my-requests')} style={{ padding: '10px 18px', borderRadius: 8, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <AlertTriangle size={15} /> View my requests
            </button>
          )
        )}
      </div>

      {/* Success popup: clearly visible, closes only when the user continues */}
      {showSuccess && (
        <div role="dialog" aria-modal="true" aria-label="Profile updated"
          style={{ position: 'fixed', inset: 0, background: 'var(--overlay, rgba(15,23,42,0.55))', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ background: 'var(--surface)', borderRadius: 16, padding: '32px 30px', maxWidth: 400, width: '100%', textAlign: 'center', boxShadow: 'var(--shadow-lg)', position: 'relative' }}>
            <button onClick={() => setShowSuccess(false)} aria-label="Close" style={{ position: 'absolute', right: 14, top: 14, background: 'none', border: 'none', color: 'var(--text-3)', cursor: 'pointer' }}>
              <X size={18} />
            </button>
            <div style={{ width: 58, height: 58, borderRadius: '50%', background: 'var(--teal-soft)', color: 'var(--teal-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
              <CheckCircle2 size={30} />
            </div>
            <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--text)' }}>Profile Updated Successfully</div>
            <p style={{ fontSize: 13, color: 'var(--text-2)', margin: '8px 0 20px', lineHeight: 1.6 }}>
              Your personal details and address changes have been saved.
            </p>
            <button className="btn-dark" onClick={() => setShowSuccess(false)} style={{ width: '100%', padding: '11px', borderRadius: 8 }}>
              Continue to Profile
            </button>
          </div>
        </div>
      )}
    </div>
  );
}