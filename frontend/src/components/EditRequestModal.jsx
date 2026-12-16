import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2 } from 'lucide-react';
import { api } from '../api/client';

// Pop-up where the reporter updates an open request (the volunteers and coordinator see the change on the timeline).
//   request : the request detail object
//   onClose / onDone(updatedRequest)
export default function EditRequestModal({ request, onClose, onDone }) {
  const [form, setForm] = useState({
    description: request.description || '',
    landmark: request.landmark || '',
    affected_people_count: request.affected_people_count || 1,
    reporter_phone: request.reporter_phone || '',
    requires_ambulance: !!request.requires_ambulance,
    requires_fire_service: !!request.requires_fire_service,
    requires_police: !!request.requires_police,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      const updated = await api.citizenEditEmergency(request.id, { ...form, affected_people_count: Number(form.affected_people_count) });
      onDone(updated);
    } catch (err) {
      setError(err.message || 'Could not update the request.');
      setBusy(false);
    }
  };

  const label = { fontSize: 11.5, fontWeight: 800, color: 'var(--text-2)', letterSpacing: '.05em', display: 'block', marginBottom: 5 };
  const box = { width: '100%', boxSizing: 'border-box' };

  return createPortal(
    <div className="modal-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <form className="modal" role="dialog" aria-modal="true" aria-labelledby="er-title" onSubmit={submit} style={{ maxWidth: 520, maxHeight: '92vh', overflowY: 'auto' }}>
        <h2 id="er-title" style={{ margin: '0 0 14px', fontSize: 19, fontWeight: 800, color: 'var(--text)' }}>Update request details</h2>

        <label style={label} htmlFor="er-desc">DESCRIPTION</label>
        <textarea id="er-desc" className="input-field" rows={4} maxLength={3000} value={form.description} onChange={(e) => set('description', e.target.value)} style={{ ...box, resize: 'vertical' }} />

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 12 }}>
          <div>
            <label style={label} htmlFor="er-people">PEOPLE AFFECTED</label>
            <input id="er-people" className="input-field" type="number" min={1} value={form.affected_people_count} onChange={(e) => set('affected_people_count', e.target.value)} style={box} />
          </div>
          <div>
            <label style={label} htmlFor="er-phone">CONTACT NUMBER</label>
            <input id="er-phone" className="input-field" inputMode="tel" value={form.reporter_phone} onChange={(e) => set('reporter_phone', e.target.value)} style={box} />
          </div>
        </div>

        <label style={{ ...label, marginTop: 12 }} htmlFor="er-land">LANDMARK</label>
        <input id="er-land" className="input-field" maxLength={200} value={form.landmark} onChange={(e) => set('landmark', e.target.value)} style={box} />

        <div style={{ ...label, marginTop: 14 }}>SERVICES NEEDED</div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13.5, color: 'var(--text)' }}>
          {[['requires_ambulance', 'Ambulance'], ['requires_fire_service', 'Fire service'], ['requires_police', 'Police']].map(([k, text]) => (
            <label key={k} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
              <input type="checkbox" checked={form[k]} onChange={(e) => set(k, e.target.checked)} /> {text}
            </label>
          ))}
        </div>

        {error && <div role="alert" style={{ marginTop: 12, fontSize: 13, color: 'var(--red-text)', fontWeight: 700 }}>{error}</div>}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
          <button type="button" className="btn-outline" onClick={onClose} disabled={busy} style={{ padding: '9px 18px', borderRadius: 8 }}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={busy} style={{ padding: '9px 18px', borderRadius: 8, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {busy && <Loader2 size={14} className="spin" />} Save changes
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
