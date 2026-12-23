import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import { iconFor } from '../../components/categoryIcons';
import LocationPicker from '../../components/LocationPicker';
import { PAGE_MAX, SEVERITY_STYLE as SEV, chip } from '../../components/RequestParts';
import {
  AlertTriangle, Sparkles, ImagePlus, X, CheckCircle, Copy,
  ShieldCheck, Battery, Radio, ArrowRight
} from 'lucide-react';

// Quick tags add a short note to the situation text with one tap
const QUICK_TAGS = [
  'Elderly present',
  'Children under 10',
  'Pregnant woman',
  'Medical / Bleeding',
  'Trapped inside',
  'Rising water',
  'Power lines down',
  'Road blocked',
  'Structural damage',
  'Need drinking water',
];
const MAX_PHOTOS = 3;
const MAX_PHOTO_MB = 5;

const SEVERITY_STYLE = {
  CRITICAL: { bg: 'var(--red-soft)', color: 'var(--red-text)', border: 'var(--border-critical)' },
  HIGH: { bg: 'var(--red-soft)', color: 'var(--red-text)', border: 'var(--border-red)' },
  MEDIUM: { bg: 'var(--amber-soft)', color: 'var(--amber-text)', border: 'var(--border-amber)' },
  LOW: { bg: 'var(--teal-soft)', color: 'var(--teal-text)', border: 'var(--border-teal)' },
};

const sectionTitle = { fontSize: 16, fontWeight: 700, color: 'var(--text)', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 };
const labelStyle = { display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-2)', marginBottom: 6, letterSpacing: '0.03em' };
const Req = () => <span style={{ color: 'var(--red-text)' }}> *</span>;


// Popup shown after a report is sent: short confirmation + the IDs the person needs
function SubmittedModal({ result, categoryName, severity, contactName, phone, isCitizen, navigateTo }) {
  const [copied, setCopied] = useState(false);
  const copy = (text) => { navigator.clipboard?.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); };
  const sev = SEV[severity] || SEV.MEDIUM;
  const row = { display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, padding: '6px 0' };
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Request submitted" style={{ position: 'fixed', inset: 0, background: 'var(--overlay, rgba(15,23,42,0.55))', backdropFilter: 'blur(2px)', zIndex: 1100, display: 'flex', justifyContent: 'center', padding: 20, overflowY: 'auto' }}>
      <div style={{ background: 'var(--surface)', border: '1px solid var(--border-primary)', borderRadius: 16, padding: '28px 26px', maxWidth: 480, width: '100%', margin: 'auto', boxShadow: 'var(--shadow-lg)', textAlign: 'center' }}>
        <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'var(--green-soft)', color: 'var(--green-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}><CheckCircle size={30} /></div>
        <h2 style={{ fontSize: 21, fontWeight: 800, color: 'var(--text)', margin: '0 0 4px' }}>Emergency Request Submitted</h2>
        <p style={{ fontSize: 13, color: 'var(--text-2)', margin: '0 0 16px' }}>A coordinator will review your request shortly.</p>
        {result.photoWarning && <div style={{ fontSize: 12, color: 'var(--amber-text)', background: 'var(--amber-soft)', border: '1px solid var(--border-amber)', borderRadius: 10, padding: 8, marginBottom: 12 }}>{result.photoWarning}</div>}

        <div style={{ background: 'var(--royal-soft)', border: '1px solid var(--border-primary)', borderRadius: 12, padding: '12px 14px', textAlign: 'left', marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: 10, color: 'var(--text-3)', letterSpacing: '0.06em' }}>REQUEST ID</div>
              <div className="font-mono" style={{ fontSize: 16, fontWeight: 800, color: 'var(--royal-text)' }}>{result.tracking_id}</div>
            </div>
            <button type="button" className="btn-outline" onClick={() => copy(result.tracking_id)} style={{ padding: '5px 10px', borderRadius: 8, fontSize: 12, display: 'flex', gap: 5, alignItems: 'center' }}><Copy size={13} /> {copied ? 'Copied' : 'Copy'}</button>
          </div>
          <div style={{ borderTop: '1px solid var(--border-primary)', marginTop: 8, paddingTop: 4 }}>
            <div style={row}><span style={{ color: 'var(--text-3)' }}>Status</span><b>Reported, awaiting review</b></div>
            <div style={row}><span style={{ color: 'var(--text-3)' }}>Incident type</span><span><b>{categoryName}</b> <span style={chip(sev)}>{severity}</span></span></div>
            <div style={row}><span style={{ color: 'var(--text-3)' }}>Contact</span><b>{contactName ? `${contactName} · ` : ''}{phone}</b></div>
          </div>
        </div>

        {/* Guests must save this code: it is the only way to track the request */}
        {result.guest_tracking_token && (
          <div style={{ background: 'var(--amber-soft)', border: '1px solid var(--border-amber)', borderRadius: 12, padding: '10px 14px', textAlign: 'left', marginBottom: 12 }}>
            <div style={{ fontSize: 11, color: 'var(--amber-text)', fontWeight: 700 }}>SECRET TRACKING CODE (shown only now, save it)</div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4 }}>
              <code style={{ fontSize: 12, wordBreak: 'break-all', color: 'var(--text)', flex: 1 }}>{result.guest_tracking_token}</code>
              <button type="button" className="btn-outline" onClick={() => copy(result.guest_tracking_token)} style={{ padding: '5px 8px', borderRadius: 8 }} aria-label="Copy code"><Copy size={13} /></button>
            </div>
          </div>
        )}

        <div style={{ fontSize: 12, color: 'var(--text-2)', marginBottom: 6 }}>Keep your phone reachable. A coordinator or volunteer may call you.</div>
        <div style={{ fontSize: 12, color: 'var(--red-text)', fontWeight: 700, marginBottom: 16 }}>If the situation becomes critical, call 112 immediately.</div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn-primary" style={{ flex: '1 1 180px', padding: '11px 14px', borderRadius: 8 }}
            onClick={() => navigateTo('guest-track', { trackingId: result.tracking_id, guestToken: result.guest_tracking_token || '' })}>
            Track Emergency Live <ArrowRight size={15} />
          </button>
          {isCitizen && <button className="btn-outline" style={{ flex: '1 1 150px', padding: '11px 14px', borderRadius: 8 }} onClick={() => navigateTo('my-requests')}>View in My Requests</button>}
        </div>
      </div>
    </div>,
    document.body
  );
}

export default function ReportEmergencyPage() {
  const { user, navigateTo, pageParams } = useAuth();
  const isCitizen = !!user;

  const [categories, setCategories] = useState([]);
  const [category, setCategory] = useState(pageParams?.category || '');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState(user?.phone_number || '');
  const [address, setAddress] = useState('');
  const [coords, setCoords] = useState(null); // {lat, lng}
  const [description, setDescription] = useState('');
  const [people, setPeople] = useState(1);
  const [photos, setPhotos] = useState([]); // [{file, url}]
  const [ai, setAi] = useState({ loading: false, data: null, error: '' });
  const [applied, setApplied] = useState(null); // suggestion the person chose to apply
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const aiRequestId = useRef(0);

  // Categories are managed by the Admin in the database
  useEffect(() => {
    api.getMetadata()
      .then((meta) => {
        const list = meta.categories || [];
        setCategories(list);
        setCategory((current) => (list.some((c) => c.code === current) ? current : list[0]?.code || ''));
      })
      .catch(() => setError('Could not load emergency categories. Check your connection and refresh.'));
  }, []);

  // AI suggestion: asks the server 0.9s after the person stops typing. It only SUGGESTS.
  useEffect(() => {
    if (description.trim().length < 15) {
      setAi({ loading: false, data: null, error: '' });
      return undefined;
    }
    const myId = ++aiRequestId.current;
    setAi((a) => ({ ...a, loading: true, error: '' }));
    const timer = setTimeout(() => {
      api.aiAssist({ description, people })
        .then((data) => { if (myId === aiRequestId.current) setAi({ loading: false, data, error: '' }); })
        .catch(() => { if (myId === aiRequestId.current) setAi({ loading: false, data: null, error: 'Suggestions are unavailable right now. You can still submit.' }); });
    }, 900);
    return () => clearTimeout(timer);
  }, [description, people]);

  // Free the browser memory used by photo previews when leaving the page
  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.url)), []); // eslint-disable-line

  const selectedCategory = categories.find((c) => c.code === category);
  const categoryName = (code) => categories.find((c) => c.code === code)?.name || code;

  const addTag = (tag) => setDescription((d) => (d.includes(tag) ? d : `${d}${d && !d.endsWith(' ') ? ' ' : ''}[${tag}] `));

  const addPhotos = (fileList) => {
    const incoming = Array.from(fileList || []);
    const room = MAX_PHOTOS - photos.length;
    const next = [];
    for (const f of incoming.slice(0, Math.max(room, 0))) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) { setError('Only JPG, PNG or WEBP photos are allowed.'); continue; }
      if (f.size > MAX_PHOTO_MB * 1024 * 1024) { setError(`${f.name} is larger than ${MAX_PHOTO_MB} MB.`); continue; }
      next.push({ file: f, url: URL.createObjectURL(f) });
    }
    if (incoming.length > room) setError(`You can attach at most ${MAX_PHOTOS} photos.`);
    setPhotos((p) => [...p, ...next]);
  };
  const removePhoto = (i) => setPhotos((p) => { URL.revokeObjectURL(p[i].url); return p.filter((_, idx) => idx !== i); });

  // The person decides: applying copies the suggestion into the form fields
  const applySuggestion = () => {
    const d = ai.data;
    if (!d) return;
    if (categories.some((c) => c.code === d.category)) setCategory(d.category);
    setApplied({ severity: d.severity, needs_ambulance: d.needs_ambulance, needs_fire_service: d.needs_fire_service, needs_police: d.needs_police });
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!category) return setError('Please choose an emergency type.');
    if (!isCitizen && !phone.trim()) return setError('Please enter a phone number so responders can reach you.');
    if (!address.trim()) return setError('Please search for a location, tap the map, or use GPS.');
    if (description.trim().length < 10) return setError('Please describe the situation in a few more words.');

    const payload = {
      emergency_type: category,
      description: description.trim(),
      address: address.trim(),
      latitude: coords?.lat ?? null,
      longitude: coords?.lng ?? null,
      affected_people_count: Math.max(1, Number(people) || 1),
      severity: applied?.severity || selectedCategory?.default_severity || 'MEDIUM',
      requires_ambulance: !!applied?.needs_ambulance,
      requires_fire_service: !!applied?.needs_fire_service,
      requires_police: !!applied?.needs_police,
      reporter_phone: phone.trim(),
    };
    if (!isCitizen) payload.reporter_name = name.trim();

    setSubmitting(true);
    try {
      const res = isCitizen ? await api.reportEmergency(payload) : await api.reportGuestEmergency(payload);
      let photoWarning = '';
      if (photos.length) {
        try { await api.uploadEmergencyPhotos(res.tracking_id, res.guest_tracking_token, photos.map((p) => p.file)); }
        catch (err) { photoWarning = `Your report was sent, but the photos could not be uploaded (${err.message}).`; }
      }
      setResult({ ...res, photoWarning });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err.message || 'Could not submit the report. If it is life-threatening, call 112 now.');
    } finally { setSubmitting(false); }
  };

  /* ---------- Form ---------- */
  return (
    <div className="animate-fade-in" style={{ maxWidth: PAGE_MAX, margin: '0 auto', padding: '36px 20px 60px' }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        <span className="tactical-tag tactical-tag-red">{isCitizen ? `Signed in as ${user.first_name || user.username}` : 'Dispatch ready · No account required'}</span>
        <span className="tactical-tag tactical-tag-green">Priority fast-tracked</span>
      </div>
      <h1 style={{ fontSize: 'clamp(28px, 4vw, 38px)', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text)', marginBottom: 8 }}>Report an Emergency</h1>
      <p style={{ fontSize: 14, color: 'var(--text-2)', maxWidth: 560, marginBottom: 22 }}>
        Immediate dispatch assistance for critical situations. Submit your location and situation below. A coordinator will verify the incident, assess its priority and arrange suitable response resources.
      </p>

      <form onSubmit={submit} className="glass-card" style={{ padding: '26px 24px' }}>
        {error && (
          <div role="alert" style={{ background: 'var(--red-soft)', border: '1px solid var(--border-red)', color: 'var(--red-text)', borderRadius: 10, padding: '10px 14px', fontSize: 13, marginBottom: 18 }}>{error}</div>
        )}

        {/* 1. Category */}
        <div style={{ ...sectionTitle, justifyContent: 'space-between' }}>
          <span>1. Select Emergency Type<Req /></span>
          <span className="tactical-tag tactical-tag-red">Required</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12, marginBottom: 26 }}>
          {categories.map((c) => {
            const Icon = iconFor(c.icon);
            const active = c.code === category;
            return (
              <button type="button" key={c.code} onClick={() => setCategory(c.code)} aria-pressed={active}
                style={{
                  textAlign: 'left', cursor: 'pointer', padding: '14px 14px', borderRadius: 12, fontFamily: 'inherit',
                  background: active ? 'var(--red-soft)' : 'var(--blue-soft)',
                  border: `1.5px solid ${active ? 'var(--border-critical)' : 'var(--border-primary)'}`,
                  color: 'var(--text)', transition: 'all .15s ease'
                }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <Icon size={22} color={active ? 'var(--red-text)' : 'var(--royal-text)'} />
                  {active && <CheckCircle size={18} color="var(--red-text)" />}
                </div>
                <div style={{ fontSize: 14, fontWeight: 700 }}>{c.name}</div>
                <div style={{ fontSize: 12, color: 'var(--text-2)', lineHeight: 1.4 }}>{c.description}</div>
              </button>
            );
          })}
        </div>

        {/* 2. Contact */}
        <div style={sectionTitle}>2. Contact &amp; Identity Verification</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14, marginBottom: 6 }}>
          <div>
            <label style={labelStyle} htmlFor="r-name">FULL NAME OR ALIAS</label>
            <input id="r-name" className="input-field" placeholder="e.g. Sarah Chen" disabled={isCitizen}
              value={isCitizen ? `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.username : name}
              onChange={(e) => setName(e.target.value)} />
            <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 4 }}>{isCitizen ? 'Taken from your account.' : 'Anonymous reports are fine. Only your phone number is needed.'}</div>
          </div>
          <div>
            <label style={labelStyle} htmlFor="r-phone">PHONE NUMBER{!isCitizen && <Req />}</label>
            <input id="r-phone" className="input-field" type="tel" placeholder="+91 98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 4 }}>Used by field coordinators to confirm your arrival.</div>
          </div>
        </div>

        {/* 3. Location */}
        <div style={{ ...sectionTitle, marginTop: 22 }}>3. Incident Location &amp; Coordinates<Req /></div>
        {/* Search any place, tap the map or use GPS (free OpenStreetMap services) */}
        <LocationPicker
          value={{ address, lat: coords?.lat ?? null, lng: coords?.lng ?? null }}
          onChange={({ address: a, lat, lng }) => {
            setAddress(a);
            setCoords(lat !== null && lng !== null ? { lat: +lat.toFixed(6), lng: +lng.toFixed(6) } : null);
          }}
        />

        {/* 4. Situation */}
        <div style={{ ...sectionTitle, marginTop: 22 }}>4. Situation Assessment<Req /></div>
        <textarea className="input-field" rows={4} style={{ resize: 'vertical' }} aria-label="Situation description"
          placeholder="Describe the situation, number of people affected, or immediate medical needs..."
          value={description} onChange={(e) => setDescription(e.target.value)} />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', margin: '10px 0 14px' }}>
          <span style={{ fontSize: 11, color: 'var(--text-3)', fontWeight: 700 }}>QUICK TAGS</span>
          {QUICK_TAGS.map((t) => (
            <button type="button" key={t} className="badge" style={{ cursor: 'pointer', textTransform: 'none', letterSpacing: 0 }} onClick={() => addTag(t)}>+ {t}</button>
          ))}
        </div>
        <div style={{ maxWidth: 200, marginBottom: 16 }}>
          <label style={labelStyle} htmlFor="r-people">PEOPLE AFFECTED</label>
          <input id="r-people" className="input-field" type="number" min={1} max={10000} value={people} onChange={(e) => setPeople(e.target.value)} />
        </div>

        {/* AI assistance (advisory only) */}
        {(ai.loading || ai.data || ai.error) && (
          <div style={{ background: 'var(--blue-soft)', border: '1px solid var(--border-primary)', borderRadius: 12, padding: 16, marginBottom: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, color: 'var(--royal-text)', fontSize: 14 }}>
                <Sparkles size={16} /> AI Emergency Assistance
              </div>
              {ai.data && <span className="badge badge-teal">{ai.data.source === 'llm' ? 'AI model' : 'Smart rules'}</span>}
            </div>
            {ai.loading && <div style={{ fontSize: 13, color: 'var(--text-2)' }}>Analysing your description…</div>}
            {ai.error && <div style={{ fontSize: 13, color: 'var(--text-2)' }}>{ai.error}</div>}
            {ai.data && !ai.loading && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, fontSize: 13 }}>
                  <div>
                    <div style={labelStyle}>SUGGESTED CATEGORY</div>
                    <div style={{ fontWeight: 700, color: 'var(--text)' }}>{categoryName(ai.data.category)}</div>
                    <span style={{ display: 'inline-block', marginTop: 6, fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 6, background: SEVERITY_STYLE[ai.data.severity]?.bg, color: SEVERITY_STYLE[ai.data.severity]?.color, border: `1px solid ${SEVERITY_STYLE[ai.data.severity]?.border}` }}>
                      {ai.data.severity} urgency
                    </span>
                  </div>
                  <div>
                    <div style={labelStyle}>SUGGESTED RESOURCES</div>
                    <div style={{ color: 'var(--text)' }}>{ai.data.suggested_resources?.join(', ') || 'Coordinator review'}</div>
                    {(ai.data.needs_ambulance || ai.data.needs_fire_service || ai.data.needs_police) && (
                      <div style={{ color: 'var(--text-2)', marginTop: 4 }}>
                        May need: {[ai.data.needs_ambulance && 'ambulance', ai.data.needs_fire_service && 'fire service', ai.data.needs_police && 'police'].filter(Boolean).join(', ')}
                      </div>
                    )}
                  </div>
                </div>
                {ai.data.summary && <div style={{ fontSize: 13, color: 'var(--text)', marginTop: 10 }}><b>Summary:</b> {ai.data.summary}</div>}
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 12 }}>
                  <button type="button" className="btn-outline" style={{ minHeight: 36, padding: '6px 14px', fontSize: 13 }} onClick={applySuggestion}>
                    {applied ? 'Applied ✓' : 'Apply suggestion'}
                  </button>
                  <span style={{ fontSize: 12, color: 'var(--text-2)' }}>AI suggestions are advisory only. Verification, priority and assignment are decided by the coordinator.</span>
                </div>
              </>
            )}
          </div>
        )}

        {/* 5. Photos */}
        <div style={{ ...sectionTitle, justifyContent: 'space-between' }}>
          <span>5. Incident Photo / Aerial Reference</span><span style={{ fontSize: 11, color: 'var(--text-3)', fontWeight: 600 }}>OPTIONAL</span>
        </div>
        <label htmlFor="r-photos" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addPhotos(e.dataTransfer.files); }}
          style={{ display: 'block', textAlign: 'center', cursor: photos.length >= MAX_PHOTOS ? 'not-allowed' : 'pointer', padding: '22px 12px', border: '1.5px dashed var(--border-primary)', borderRadius: 12, background: 'var(--blue-soft)' }}>
          <ImagePlus size={26} color="var(--royal-text)" />
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>Drag &amp; drop photos, or <span style={{ color: 'var(--royal-text)', textDecoration: 'underline' }}>browse files</span></div>
          <div style={{ fontSize: 12, color: 'var(--text-2)' }}>JPG, PNG or WEBP, up to {MAX_PHOTOS} photos, {MAX_PHOTO_MB} MB each</div>
        </label>
        <input id="r-photos" type="file" accept="image/jpeg,image/png,image/webp" multiple style={{ display: 'none' }}
          disabled={photos.length >= MAX_PHOTOS} onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }} />
        {photos.length > 0 && (
          <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
            {photos.map((p, i) => (
              <div key={p.url} style={{ position: 'relative' }}>
                <img src={p.url} alt={`Attached ${i + 1}`} style={{ width: 96, height: 72, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border)' }} />
                <button type="button" aria-label="Remove photo" onClick={() => removePhoto(i)}
                  style={{ position: 'absolute', top: -6, right: -6, width: 22, height: 22, borderRadius: '50%', border: '1px solid var(--border-red)', background: 'var(--surface)', color: 'var(--red-text)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={12} /></button>
              </div>
            ))}
          </div>
        )}

        {/* Notice + submit */}
        <div style={{ display: 'flex', gap: 10, background: 'var(--red-soft)', border: '1px solid var(--border-red)', borderRadius: 12, padding: 14, margin: '24px 0 16px', fontSize: 13, color: 'var(--text)' }}>
          <AlertTriangle size={18} color="var(--red-text)" style={{ flexShrink: 0, marginTop: 2 }} />
          <div><b style={{ color: 'var(--red-text)' }}>EMERGENCY DISPATCH NOTICE</b><br />
            Your emergency request will be securely submitted to the ResQLink coordination desk. A coordinator will verify the incident, assess its priority and arrange suitable response resources.</div>
        </div>
        <button type="submit" className="btn-danger" style={{ width: '100%', fontSize: 16, minHeight: 50 }} disabled={submitting || !category}>
          {submitting ? 'Submitting…' : 'Submit Emergency Request'} {!submitting && <ArrowRight size={18} />}
        </button>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 10, fontSize: 12 }}>
          <span style={{ color: 'var(--text-2)' }}>India Emergency Helpline: <b>112</b></span>
          <span style={{ color: 'var(--red-text)', fontWeight: 600 }}>For immediate extreme danger, call 112 directly</span>
        </div>
      </form>

      {/* Safety tips */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginTop: 20 }}>
        {[
          { icon: ShieldCheck, t: 'Stay Clear', d: 'Avoid standing near downed power lines or unstable water-damaged masonry walls.' },
          { icon: Battery, t: 'Battery Conservation', d: 'Switch phone to Low Power Mode. Do not run streaming video or high-brightness GPS apps.' },
          { icon: Radio, t: 'Signal Beacon', d: 'Use a flashlight to signal rescuers. Stay visible, and keep your phone on.' },
        ].map(({ icon: Icon, t, d }) => (
          <div key={t} className="glass-card card-primary" style={{ padding: 14 }}>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontWeight: 700, color: 'var(--royal-text)', fontSize: 13 }}><Icon size={15} /> {t}</div>
            <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 4 }}>{d}</div>
          </div>
        ))}
      </div>

      {/* Confirmation popup after submitting */}
      {result && (
        <SubmittedModal result={result} isCitizen={isCitizen} navigateTo={navigateTo}
          categoryName={selectedCategory?.name || result.emergency_type_display || 'Emergency'}
          severity={result.severity || applied?.severity || selectedCategory?.default_severity || 'MEDIUM'}
          contactName={isCitizen ? (user?.first_name || user?.username) : name.trim()} phone={phone} />
      )}
    </div>
  );
}