import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Lock, MapPin, Phone, MessageSquare, Mic, Check, Clock, Loader2, X } from 'lucide-react';
import { loadLeaflet, pinIcon, TILE_URL, TILE_ATTRIBUTION, TILE_OPTIONS } from '../utils/leaflet';
import { api } from '../api/client';

// ── One page width for every page of the app ────────────────────────────────
// Change this single number to resize all pages together.
export const PAGE_MAX = 1200;

// ── Shared colours for status and severity chips ────────────────────────────
export const STATUS_STYLE = {
  REPORTED:     { bg: 'var(--amber-soft)',  color: 'var(--amber-text)',  border: 'var(--border-amber)' },    // waiting for review
  VERIFIED:     { bg: 'var(--violet-soft)', color: 'var(--violet-text)', border: 'var(--border-violet)' },   // checked by an admin
  ACKNOWLEDGED: { bg: 'var(--violet-soft)', color: 'var(--violet-text)', border: 'var(--border-violet)' },
  ASSIGNED:     { bg: 'var(--st-assigned-bg)', color: 'var(--st-assigned-text)', border: 'var(--st-assigned-border)' },  // a team is assigned
  IN_PROGRESS:  { bg: 'var(--teal-soft)',   color: 'var(--teal-text)',   border: 'var(--border-teal)' },     // team is on the job
  RESOLVED:     { bg: 'var(--green-soft)',  color: 'var(--green-text)',  border: 'var(--border-green)' },    // finished
  CANCELLED:    { bg: 'var(--surface-3)',   color: 'var(--text-3)',      border: 'var(--border)' },          // closed without help
  DEFAULT:      { bg: 'var(--amber-soft)',  color: 'var(--amber-text)',  border: 'var(--border-amber)' },
};
export const SEVERITY_STYLE = {
  CRITICAL: { bg: 'var(--red-soft)', color: 'var(--red-text)', border: 'var(--border-critical)' },
  HIGH: { bg: 'var(--red-soft)', color: 'var(--red-text)', border: 'var(--border-red)' },
  MEDIUM: { bg: 'var(--amber-soft)', color: 'var(--amber-text)', border: 'var(--border-amber)' },
  LOW: { bg: 'var(--teal-soft)', color: 'var(--teal-text)', border: 'var(--border-teal)' },
};
// Small rounded label (status / severity)
export const chip = (s) => ({
  background: s.bg, color: s.color, border: `1px solid ${s.border}`, display: 'inline-block',
  fontSize: 10, fontWeight: 700, padding: '3px 9px', borderRadius: 999,
  letterSpacing: '0.04em', textTransform: 'uppercase', whiteSpace: 'nowrap',
});

// "07 Dec 2026, 02:15 PM"
export const fmtDateTime = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}, ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}`;
};
const fmtClock = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }) : '');

// ── Layout css (two columns on desktop, one column on phones) ───────────────
export function RequestStyles() {
  return (
    <style>{`
      .rq-grid { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 20px; align-items: start; }
      .rq-col { display: flex; flex-direction: column; gap: 20px; min-width: 0; }
      .rq-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 16px; }
      .rq-steps { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; }
      @media (max-width: 900px) {
        .rq-grid { grid-template-columns: 1fr; }
        .rq-steps { grid-template-columns: 1fr; }
      }
      @media print { nav, footer, .no-print { display: none !important; } }

      /* Green "track" theme: add className="rq-green" to the page wrapper.
         Cards get a teal border, a thin green top line and a soft shadow; blue accents turn teal. */
      .rq-green {
        --royal-text: var(--teal-text);
        --border-primary: var(--border-teal);
        background: linear-gradient(180deg, var(--teal-soft) 0, var(--bg) 340px) !important;
      }
      .rq-green .rq-panel {
        position: relative; overflow: hidden;
        border-color: var(--border-teal) !important;
        box-shadow: 0 1px 2px rgba(15, 118, 110, 0.06), 0 8px 22px rgba(15, 118, 110, 0.07) !important;
      }
      .rq-green .rq-panel::before {
        content: ''; position: absolute; left: 0; right: 0; top: 0; height: 3px;
        background: linear-gradient(90deg, var(--teal), var(--green));
      }
      .rq-green .rq-panel-title { color: var(--teal-text) !important; }
      .rq-green .btn-outline { border-color: var(--border-teal); color: var(--teal-text); }
      .rq-green .btn-outline:hover:not(:disabled) { background: var(--teal-soft); }
    `}</style>
  );
}

// ── White card with a small caps title ──────────────────────────────────────
export function Panel({ title, badge, children, style, className }) {
  return (
    <section className={['rq-panel', className].filter(Boolean).join(' ')} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '18px 20px', boxShadow: 'var(--shadow-sm)', ...style }}>
      {(title || badge) && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <div className="rq-panel-title" style={{ fontFamily: 'var(--font-mono)', fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-2)' }}>{title}</div>
          {badge}
        </div>
      )}
      {children}
    </section>
  );
}

// Label above a value
export function Field({ label, children, mono }) {
  return (
    <div>
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>{label}</div>
      <div className={mono ? 'font-mono' : undefined} style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', wordBreak: 'break-word' }}>{children || '—'}</div>
    </div>
  );
}

// ── Status steps ─────────────────────────────────────────────────────────────
const STEPS = [
  { label: 'Request Submitted', desc: 'Your request reached the coordination desk.' },
  { label: 'Coordinator Verified', desc: 'A coordinator checked the details and priority.' },
  { label: 'Volunteer Assigned', desc: 'A volunteer or response team is assigned to you.' },
  { label: 'Assistance in Progress', desc: 'Help is on the way or already on site.' },
  { label: 'Emergency Resolved', desc: 'The emergency has been handled.' },
];
// Which step each backend status belongs to
const STATUS_RANK = { REPORTED: 0, VERIFIED: 1, ACKNOWLEDGED: 1, ASSIGNED: 2, IN_PROGRESS: 3, RESOLVED: 4 };

// True once a volunteer / team has been assigned (this switches on the locked panels)
export const isAssigned = (status) => ['ASSIGNED', 'IN_PROGRESS', 'RESOLVED'].includes(status);

// Builds the 5 steps with done / current / todo and the time each one happened
export function buildSteps(status, history = [], createdAt) {
  const asc = [...history].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  // A cancelled request keeps the furthest step it had reached
  const reached = asc.reduce((m, h) => Math.max(m, STATUS_RANK[h.status] ?? 0), 0);
  const rank = status === 'CANCELLED' ? reached : (STATUS_RANK[status] ?? 0);
  return STEPS.map((s, i) => {
    const entry = asc.find((h) => (STATUS_RANK[h.status] ?? -1) === i);
    const time = i === 0 ? (entry?.created_at || createdAt) : entry?.created_at;
    let state = 'todo';
    if (i < rank || (i === rank && status === 'RESOLVED')) state = 'done';
    else if (i === rank) state = status === 'CANCELLED' ? 'done' : 'current';
    return { ...s, state, time };
  });
}

const dotStyle = (state) => ({
  width: 26, height: 26, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
  background: state === 'done' ? 'var(--teal)' : state === 'current' ? 'var(--royal)' : 'var(--surface-3)',
  color: state === 'todo' ? 'var(--text-3)' : '#fff', fontSize: 11, fontWeight: 800,
  boxShadow: state === 'current' ? '0 0 0 4px var(--royal-soft)' : 'none',
});

// Vertical list (used on the details page)
export function VerticalTimeline({ steps }) {
  return (
    <div>
      {steps.map((s, i) => (
        <div key={s.label} style={{ display: 'flex', gap: 12, position: 'relative', paddingBottom: i === steps.length - 1 ? 0 : 18 }}>
          {i < steps.length - 1 && <span style={{ position: 'absolute', left: 12, top: 28, bottom: 0, width: 2, background: s.state === 'done' ? 'var(--teal)' : 'var(--border)' }} />}
          <span style={dotStyle(s.state)}>{s.state === 'done' ? <Check size={14} /> : i + 1}</span>
          <div style={{ opacity: s.state === 'todo' ? 0.55 : 1 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>{s.label}</div>
            <div style={{ fontSize: 12, color: 'var(--text-2)' }}>{s.state === 'todo' ? 'Waiting' : s.desc}</div>
            {s.time && <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 2 }}>{fmtDateTime(s.time)}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}

// Row of 5 steps (used on the tracking page)
export function HorizontalTimeline({ steps }) {
  return (
    <div className="rq-steps">
      {steps.map((s, i) => (
        <div key={s.label} style={{
          border: `1px solid ${s.state === 'current' ? 'var(--border-primary)' : 'var(--border)'}`,
          background: s.state === 'current' ? 'var(--royal-soft)' : 'var(--surface)',
          borderRadius: 12, padding: '12px 12px', opacity: s.state === 'todo' ? 0.6 : 1,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={dotStyle(s.state)}>{s.state === 'done' ? <Check size={14} /> : i + 1}</span>
            {s.time && <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-3)' }}>{fmtClock(s.time)}</span>}
          </div>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>{s.label}</div>
          <div style={{ fontSize: 11, color: 'var(--text-2)', marginTop: 2 }}>{s.state === 'todo' ? 'Waiting' : s.desc}</div>
        </div>
      ))}
    </div>
  );
}

// ── Map (free OpenStreetMap through Leaflet) ────────────────────────────────
function PinMap({ lat, lng }) {
  const ref = useRef(null);
  useEffect(() => {
    let map; let dead = false;
    loadLeaflet().then((L) => {
      if (dead || !ref.current) return;
      map = L.map(ref.current, { zoomControl: true, scrollWheelZoom: false }).setView([lat, lng], 15);
      L.tileLayer(TILE_URL, { ...TILE_OPTIONS, attribution: TILE_ATTRIBUTION }).addTo(map);
      L.marker([lat, lng], { icon: pinIcon(L) }).addTo(map);
    }).catch(() => {});
    return () => { dead = true; if (map) map.remove(); };
  }, [lat, lng]);
  return <div ref={ref} style={{ height: 260, borderRadius: 12, background: 'var(--surface-3)', overflow: 'hidden' }} />;
}

// Address, landmark and map. The map shows only when the report has a saved pin.
export function LocationPanel({ address, landmark, latitude, longitude }) {
  const hasPin = latitude !== null && longitude !== null && !Number.isNaN(Number(latitude));
  return (
    <Panel title="Incident Location">
      <div className="rq-fields" style={{ marginBottom: hasPin ? 14 : 0 }}>
        <Field label="Address">{address}</Field>
        {landmark && <Field label="Landmark">{landmark}</Field>}
        {hasPin && <Field label="Coordinates" mono>{Number(latitude).toFixed(5)}, {Number(longitude).toFixed(5)}</Field>}
      </div>
      {hasPin ? <PinMap lat={Number(latitude)} lng={Number(longitude)} /> : (
        <div style={{ marginTop: 14, padding: 16, textAlign: 'center', color: 'var(--text-3)', fontSize: 13, border: '1px dashed var(--border)', borderRadius: 12 }}>
          <MapPin size={22} /><div>No map pin was saved for this request.</div>
        </div>
      )}
    </Panel>
  );
}

// Small grey box used while a section is switched off
const lockedBox = { display: 'flex', gap: 10, alignItems: 'center', padding: 14, borderRadius: 12, background: 'var(--surface-2)', border: '1px dashed var(--border)', color: 'var(--text-3)', fontSize: 13 };

// Assigned volunteer. Locked until the request is assigned.
// `volunteer` is optional ({ name, phone, ... }); it will be sent by the backend once volunteer assignment is built.
export function TeamPanel({ status, volunteer }) {
  const assigned = isAssigned(status);
  return (
    <Panel title="Assigned Response Team" badge={!assigned && <Lock size={14} color="var(--text-3)" />}>
      {!assigned && (
        <div style={lockedBox}><Lock size={18} /> No volunteer assigned yet. A coordinator will assign one after verifying your request.</div>
      )}
      {assigned && !volunteer && (
        <div style={{ ...lockedBox, borderStyle: 'solid', color: 'var(--text-2)' }}>A volunteer has been assigned. Their details will appear here.</div>
      )}
      {assigned && volunteer && (
        <div>
          <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>{volunteer.name}</div>
          {volunteer.phone && <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 2 }}>{volunteer.phone}</div>}
          {volunteer.phone && (
            <a href={`tel:${volunteer.phone}`} className="btn-success" style={{ marginTop: 12, padding: '9px 14px', borderRadius: 8, display: 'inline-flex', alignItems: 'center', gap: 6, textDecoration: 'none', fontSize: 13 }}>
              <Phone size={14} /> Direct Call
            </a>
          )}
        </div>
      )}
    </Panel>
  );
}

// One switched-off button with a reason on hover
export function DisabledAction({ icon, children, reason }) {
  return (
    <button type="button" className="btn-outline" disabled title={reason}
      style={{ width: '100%', padding: '10px 12px', borderRadius: 8, fontSize: 13, display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'flex-start' }}>
      {icon} {children}
    </button>
  );
}

// Chat and voice call. Both stay off for now; they switch on when these features are built.
export function CommunicationPanel({ status }) {
  const assigned = isAssigned(status);
  const reason = assigned ? 'Coming soon' : 'Available after a volunteer is assigned';
  return (
    <Panel title="Communication Centre" badge={<Lock size={14} color="var(--text-3)" />}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <DisabledAction icon={<MessageSquare size={15} />} reason={reason}>Chat with volunteer</DisabledAction>
        <DisabledAction icon={<Mic size={15} />} reason={reason}>Voice call</DisabledAction>
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 10, display: 'flex', gap: 6, alignItems: 'center' }}><Clock size={12} /> {reason}.</div>
    </Panel>
  );
}

// ── Attached photos (citizen/guest/volunteer upload, visible to the reporter, the assigned team
// and admins) ──
// The backend decides who may see this emergency's photos at all (see emergencies/views.py's
// _media_access()); this panel does not repeat that check, it just asks and shows whatever the
// server is willing to return. Each private photo needs the login header to fetch (same as the
// avatar), so a plain <img src="..."> cannot load it directly — every photo is first pulled in
// as a blob (api.getEmergencyMediaBlobUrl), exactly like ProfilePage already does for the avatar.
//
// canManage: show a delete button on each photo (the reporter, a confirmed team member and an
// admin may all remove any photo on their own report — see EmergencyMediaView.delete()).
// canUpload: show an "Add Photos" control (needs trackingId, and guestToken for a guest report).
// Each photo is public or private by the uploader's own choice at upload time (default public,
// so it can show up in the "Our Works" gallery); that choice never changes after upload.
export function PhotosPanel({ emergencyId, canManage = false, canUpload = false, canPublish = false, trackingId, guestToken }) {
  const MAX_PHOTOS = 3;
  const [items, setItems] = useState(null);   // null = still loading the list, [] = none attached
  const [urls, setUrls] = useState({});       // media id -> local object URL, filled in one by one
  const [broken, setBroken] = useState({});   // media id -> true if image fetch failed
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(null);     // media id currently shown full-size, or null
  const [confirmDelete, setConfirmDelete] = useState(null);  // media id pending a Yes/No, or null
  const [deleting, setDeleting] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [isPublicChoice, setIsPublicChoice] = useState(canPublish);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const fileInputRef = useRef(null);

  const reload = () => {
    setItems(null);
    setUrls({});
    setBroken({});
    setFailed(false);
    api.getEmergencyMedia(emergencyId, guestToken).then(setItems).catch(() => setFailed(true));
  };

  // Step 1: which photos exist (id/size/type/is_public only — no image bytes yet)
  useEffect(() => { reload(); }, [emergencyId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Step 2: if the server already returned a signed cloud URL (Cloudinary/S3), use it directly
  // so the browser loads straight from the CDN with no CORS redirect or proxy delay. Otherwise
  // (local disk storage), fetch each photo's bytes with the auth header as a blob URL.
  useEffect(() => {
    if (!items || !items.length) return undefined;
    let dead = false;
    const madeUrls = [];
    const direct = {};
    items.forEach((m) => {
      if (m.url) {
        direct[m.id] = m.url;
      } else {
        api.getEmergencyMediaBlobUrl(emergencyId, m.id, guestToken)
          .then((url) => {
            if (dead) { URL.revokeObjectURL(url); return; }
            madeUrls.push(url);
            setUrls((prev) => ({ ...prev, [m.id]: url }));
          })
          .catch(() => {
            if (!dead) setBroken((prev) => ({ ...prev, [m.id]: true }));
          });
      }
    });
    if (Object.keys(direct).length) setUrls((prev) => ({ ...prev, ...direct }));
    // Object URLs hold the image in memory until revoked, so clean them up when this panel goes away
    return () => { dead = true; madeUrls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [items, emergencyId]);

  const doDelete = async (mediaId) => {
    setDeleting(true);
    try {
      await api.deleteEmergencyMedia(emergencyId, mediaId);
      if (urls[mediaId]) URL.revokeObjectURL(urls[mediaId]);
      setItems((prev) => prev.filter((m) => m.id !== mediaId));
      setOpen((cur) => (cur === mediaId ? null : cur));
    } catch { /* the thumbnail simply stays put; nothing destructive half-happened */ }
    setDeleting(false);
    setConfirmDelete(null);
  };

  const doUpload = async (files) => {
    if (!files || !files.length) return;
    setUploading(true);
    setUploadError('');
    try {
      await api.uploadEmergencyPhotos(trackingId, guestToken, Array.from(files), canPublish ? isPublicChoice : false);
      setShowUpload(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      reload();
    } catch (e) {
      setUploadError(e.message || 'Could not upload those photos.');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
    setUploading(false);
  };

  if (failed) return null;                                           // quiet failure: the rest of the page still works
  if (items && items.length === 0 && !canUpload) return null;        // nothing attached, and no way to add any here
  const myGroup = canPublish ? 'VOLUNTEER' : 'REPORTER';
  const myCount = items ? items.filter((m) => (m.uploader_role || 'REPORTER') === myGroup).length : 0;
  const atLimit = items && myCount >= MAX_PHOTOS;

  return (
    <Panel title={items ? (canUpload ? `Attached Photos (${items.length} · you added ${myCount} of ${MAX_PHOTOS})` : `Attached Photos (${items.length})`) : 'Attached Photos'}
      badge={canUpload && !atLimit && (
        <button type="button" onClick={() => setShowUpload((v) => !v)}
          style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--royal-text)', background: 'none', border: 'none', cursor: 'pointer' }}>
          {showUpload ? 'Cancel' : '+ Add Photos'}
        </button>
      )}>
      {showUpload && (
        <div style={{ border: '1px dashed var(--border)', borderRadius: 10, padding: 12, marginBottom: 12, display: 'grid', gap: 8 }}>
          <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple
            onChange={(e) => doUpload(e.target.files)} disabled={uploading} style={{ fontSize: 12.5 }} />
          {canPublish ? (
            <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, color: 'var(--text-2)', cursor: 'pointer' }}>
              <input type="checkbox" checked={isPublicChoice} onChange={(e) => setIsPublicChoice(e.target.checked)} disabled={uploading} />
              Make these photos public (shown to everyone on the "Our Works" page)
            </label>
          ) : (
            <div style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
              These photos are private and visible only to our response team and coordinators.
            </div>
          )}
          <div style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
            JPG, PNG or WEBP, up to 5 MB each. {items ? `${MAX_PHOTOS - myCount} slot(s) remaining for you.` : ''}
          </div>
          {uploading && <div style={{ fontSize: 12.5, color: 'var(--text-3)', display: 'flex', alignItems: 'center', gap: 6 }}><Loader2 className="spin" size={13} /> Uploading…</div>}
          {uploadError && <div style={{ fontSize: 12.5, color: 'var(--red-text)' }}>{uploadError}</div>}
        </div>
      )}
      {canUpload && atLimit && (
        <div style={{ fontSize: 12, color: 'var(--text-3)', marginBottom: 10 }}>
          You have reached your limit of {MAX_PHOTOS} photos. Remove one of your photos to upload a replacement.
        </div>
      )}

      {!items ? (
        <div style={{ fontSize: 13, color: 'var(--text-3)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <Loader2 className="spin" size={15} /> Loading photos…
        </div>
      ) : items.length === 0 ? (
        <div style={{ fontSize: 13, color: 'var(--text-3)' }}>No photos attached yet.</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))', gap: 10 }}>
          {items.map((m) => (
            <div key={m.id} style={{ position: 'relative' }}>
              <button type="button" onClick={() => urls[m.id] && setOpen(m.id)}
                style={{
                  padding: 0, border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden', width: '100%',
                  background: 'var(--surface-2)', aspectRatio: '1 / 1', cursor: urls[m.id] ? 'zoom-in' : 'default', display: 'block',
                }}>
                {urls[m.id] && !broken[m.id] ? (
                  <img src={urls[m.id]} alt="Attached to this report"
                    onError={() => setBroken((prev) => ({ ...prev, [m.id]: true }))}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                ) : broken[m.id] ? (
                  <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, color: 'var(--red-text)', padding: 4, textAlign: 'center' }}>
                    Could not load
                  </div>
                ) : (
                  <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Loader2 className="spin" size={16} color="var(--text-3)" />
                  </div>
                )}
              </button>
              {!m.is_public && (
                <span title="Private — only you and the response team can see this"
                  style={{ position: 'absolute', top: 5, left: 5, display: 'flex', alignItems: 'center', justifyContent: 'center', width: 20, height: 20, borderRadius: 6, background: 'rgba(0,0,0,.55)', color: '#fff' }}>
                  <Lock size={11} />
                </span>
              )}
              {canManage && (
                <button type="button" title="Remove this photo" onClick={() => setConfirmDelete(m.id)}
                  style={{ position: 'absolute', top: 5, right: 5, display: 'flex', alignItems: 'center', justifyContent: 'center', width: 22, height: 22, borderRadius: 6, border: 'none', background: 'rgba(0,0,0,.55)', color: '#fff', cursor: 'pointer' }}>
                  <X size={13} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Full-size view rendered in a portal so CSS transforms on parent cards/pages never clip it */}
      {open && urls[open] && createPortal(
        <div role="dialog" aria-label="Photo, full size" onClick={() => setOpen(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: '24px 16px', boxSizing: 'border-box' }}>
          <img src={urls[open]} alt="Attached to this report, full size" onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '88vw', maxHeight: '80vh', objectFit: 'contain', borderRadius: 10, boxShadow: '0 10px 40px rgba(0,0,0,0.5)' }} />
          <button type="button" onClick={() => setOpen(null)} aria-label="Close"
            style={{ position: 'fixed', top: 18, right: 18, background: 'rgba(255,255,255,.18)', border: 'none', color: '#fff', borderRadius: '50%', width: 38, height: 38, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', zIndex: 2001 }}>
            <X size={18} />
          </button>
        </div>,
        document.body,
      )}

      {/* Destructive action: a real Yes/No rendered in a portal so it always centers on screen */}
      {confirmDelete && createPortal(
        <div className="modal-overlay" role="presentation" style={{ zIndex: 2000 }} onMouseDown={(e) => { if (e.target === e.currentTarget && !deleting) setConfirmDelete(null); }}>
          <div className="modal" role="dialog" aria-modal="true" style={{ maxWidth: 400 }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 800, color: 'var(--text)' }}>Remove this photo?</h3>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--text-2)' }}>This cannot be undone.</p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn-outline" onClick={() => setConfirmDelete(null)} disabled={deleting}>No</button>
              <button type="button" className="btn-danger" onClick={() => doDelete(confirmDelete)} disabled={deleting}>{deleting ? 'Removing…' : 'Yes, remove it'}</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </Panel>
  );
}

// Newest-first list of status changes with the coordinator's notes
export function UpdatesList({ history = [] }) {
  const list = [...history].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  if (!list.length) return <div style={{ fontSize: 13, color: 'var(--text-3)' }}>No updates yet. A coordinator will review your request.</div>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {list.map((h) => (
        <div key={h.id || h.created_at} style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 10, padding: '10px 12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <span style={chip(STATUS_STYLE[h.status] || STATUS_STYLE.DEFAULT)}>{(h.status || '').replace('_', ' ')}</span>
            <span style={{ fontSize: 11, color: 'var(--text-3)' }}>{fmtDateTime(h.created_at)}</span>
          </div>
          {h.notes && <div style={{ fontSize: 13, color: 'var(--text)', marginTop: 6 }}>{h.notes}</div>}
          {h.updated_by_name && <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 4 }}>Updated by {h.updated_by_name}</div>}
        </div>
      ))}
    </div>
  );
}