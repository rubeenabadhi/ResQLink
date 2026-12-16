import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { UserPlus, Search, X, CheckCircle2, MapPin, Truck } from 'lucide-react';
import { api } from '../../api/client.js';
import { Initials, EmptyState, LoadingBlock } from './AdminParts.jsx';

// Roles the Admin can give a new team member
const ROLES = [
  'Team Member',
  'Medical Support / Paramedic',
  'Rescue / Boat Operator',
  'Aquatic Support / Co-pilot',
  'Logistics & Communications',
  'Crowd & Evacuation Support',
];

// Pop-up to add one more volunteer to a request's response team.
// Drawn on document.body (createPortal) so page animations can never clip it.
export default function AddVolunteerModal({ emergency, onClose, onAdded }) {
  const [list, setList] = useState(null);       // null = still loading
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [skill, setSkill] = useState('');
  const [selected, setSelected] = useState(null);
  const [role, setRole] = useState(ROLES[0]);
  const [busy, setBusy] = useState(false);
  const [allSkills, setAllSkills] = useState([]);   // skill chips, taken from the first (unfiltered) load

  // Load available volunteers; when the search text or the skill chip changes, load again (after a short pause)
  useEffect(() => {
    let stale = false;
    const t = setTimeout(() => {
      api.adminAvailableVolunteers(emergency.id, { q, skill })
        .then((d) => {
          if (stale) return;
          setList(d.results || []);
          setError('');
          if (!q && !skill) {
            const counts = {};
            (d.results || []).forEach((v) => (v.skills || '').split(',').map((s) => s.trim()).filter(Boolean)
              .forEach((s) => { counts[s] = (counts[s] || 0) + 1; }));
            setAllSkills(Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 6));
          }
        })
        .catch((e) => { if (!stale) setError(e.message || 'Could not load volunteers.'); });
    }, q ? 300 : 0);
    return () => { stale = true; clearTimeout(t); };
  }, [emergency.id, q, skill]);

  const total = useMemo(() => (!q && !skill && list ? list.length : null), [list, q, skill]);

  const submit = async () => {
    if (!selected || busy) return;
    setBusy(true);
    setError('');
    try {
      const member = await api.adminAddTeamMember(emergency.id, { volunteer_id: selected.id, team_role: role });
      onAdded(member);
    } catch (e) {
      setError(e.message || 'Could not add this volunteer.');
      setBusy(false);
    }
  };

  const chip = (active) => ({
    padding: '5px 12px', borderRadius: 999, fontSize: 11.5, fontWeight: 700, cursor: 'pointer',
    border: `1px solid ${active ? 'var(--navy)' : 'var(--border)'}`,
    background: active ? 'var(--navy)' : 'var(--surface-2)', color: active ? '#fff' : 'var(--text-2)',
  });

  return createPortal(
    <div className="modal-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="addvol-title"
        style={{ maxWidth: 680, width: '100%', maxHeight: '92vh', display: 'flex', flexDirection: 'column', padding: 0, overflow: 'hidden' }}>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '18px 22px', borderBottom: '1px solid var(--border)' }}>
          <span style={{ width: 42, height: 42, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--teal-soft)', color: 'var(--teal-text)', flexShrink: 0 }}>
            <UserPlus size={21} />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id="addvol-title" style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>Add Volunteer to Response Team</h2>
            <div className="font-mono" style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {emergency.tracking_id} &middot; {emergency.title}
            </div>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close"
            style={{ background: 'none', border: 'none', color: 'var(--text-3)', cursor: 'pointer' }}><X size={20} /></button>
        </div>

        {/* Body */}
        <div style={{ padding: '16px 22px', overflowY: 'auto', flex: 1 }}>
          <div style={{ position: 'relative', marginBottom: 12 }}>
            <Search size={15} color="var(--text-3)" style={{ position: 'absolute', left: 12, top: 11 }} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search available volunteers by name or skill…"
              style={{ width: '100%', boxSizing: 'border-box', padding: '9px 12px 9px 34px', borderRadius: 8, border: '1px solid var(--border-input)', background: 'var(--surface)', color: 'var(--text)', fontSize: 13 }} />
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
            <button type="button" style={chip(!skill)} onClick={() => setSkill('')}>
              All available{total !== null ? ` (${total})` : ''}
            </button>
            {allSkills.map(([s, n]) => (
              <button key={s} type="button" style={chip(skill === s)} onClick={() => setSkill(skill === s ? '' : s)}>{s} ({n})</button>
            ))}
          </div>

          <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--text-3)', marginBottom: 8 }}>
            Select a volunteer
          </div>

          {error && <div style={{ background: 'var(--red-soft)', color: 'var(--red-text)', border: '1px solid var(--border-red)', borderRadius: 8, padding: '9px 12px', fontSize: 13, marginBottom: 10 }}>{error}</div>}
          {list === null && !error && <LoadingBlock text="Loading volunteers…" />}
          {list && list.length === 0 && <EmptyState text="No available volunteers match." />}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {(list || []).map((v) => {
              const on = selected?.id === v.id;
              return (
                <button key={v.id} type="button" onClick={() => setSelected(v)} aria-pressed={on}
                  style={{ textAlign: 'left', cursor: 'pointer', background: on ? 'var(--teal-soft)' : 'var(--surface)', color: 'var(--text)', borderRadius: 12, padding: '12px 14px',
                    border: `${on ? 2 : 1}px solid ${on ? 'var(--teal-text)' : 'var(--border)'}`, display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                  <span style={{ width: 20, height: 20, borderRadius: 999, flexShrink: 0, marginTop: 2, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    border: `2px solid ${on ? 'var(--teal-text)' : 'var(--border-input)'}`, background: on ? 'var(--teal-text)' : 'transparent', color: '#fff' }}>
                    {on && <CheckCircle2 size={12} />}
                  </span>
                  <Initials name={v.name} size={36} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <b style={{ fontSize: 14 }}>{v.name}</b>
                      <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.05em', textTransform: 'uppercase', padding: '2px 8px', borderRadius: 999,
                        background: v.is_available ? 'var(--green-soft)' : 'var(--surface-3)', color: v.is_available ? 'var(--green-text)' : 'var(--text-3)',
                        border: `1px solid ${v.is_available ? 'var(--border-green)' : 'var(--border)'}` }}>
                        {v.is_available ? 'Available' : 'Marked unavailable'}
                      </span>
                      {v.active_assignments > 0 && (
                        <span style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', padding: '2px 8px', borderRadius: 999, background: 'var(--amber-soft)', color: 'var(--amber-text)', border: '1px solid var(--border-amber)' }}>
                          On {v.active_assignments} live assignment{v.active_assignments > 1 ? 's' : ''}
                        </span>
                      )}
                    </span>
                    <span style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 12, color: 'var(--text-2)', marginTop: 5 }}>
                      {v.city && <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><MapPin size={12} /> {v.city}</span>}
                      {v.vehicle_type && v.vehicle_type !== 'NONE' && <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><Truck size={12} /> {String(v.vehicle_type).replace('_', ' ')}</span>}
                      {v.phone && <span className="font-mono">{v.phone}</span>}
                    </span>
                    {v.skills && (
                      <span style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 7 }}>
                        {v.skills.split(',').map((s) => s.trim()).filter(Boolean).map((s) => (
                          <span key={s} style={{ fontSize: 11, padding: '2px 8px', borderRadius: 6, background: 'var(--surface-3)', color: 'var(--text-2)', border: '1px solid var(--border)' }}>{s}</span>
                        ))}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--text-3)', margin: '16px 0 6px' }}>
            Assign deployment role in team
          </div>
          <select value={role} onChange={(e) => setRole(e.target.value)}
            style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--border-input)', background: 'var(--surface)', color: 'var(--text)', fontSize: 13 }}>
            {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>

        {/* Footer */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, padding: '14px 22px', borderTop: '1px solid var(--border)', background: 'var(--surface)' }}>
          <button type="button" className="btn-outline" onClick={onClose} disabled={busy} style={{ padding: '10px 18px', borderRadius: 8, fontSize: 13 }}>Cancel</button>
          <button type="button" className="btn-success" onClick={submit} disabled={!selected || busy}
            style={{ padding: '10px 18px', borderRadius: 8, fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <UserPlus size={15} /> {busy ? 'Adding…' : 'Confirm & add to team'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
