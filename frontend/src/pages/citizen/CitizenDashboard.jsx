import React, { useEffect, useMemo, useRef, useState } from 'react';
import useAutoRefresh from '../../hooks/useAutoRefresh.js';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import StatCard from '../../components/StatCard';
import { loadLeaflet, pinIcon, TILE_URL, TILE_ATTRIBUTION, TILE_OPTIONS } from '../../utils/leaflet';
import {
  AlertTriangle, Phone, Plus, ListChecks, Activity, CheckCircle2, Hourglass, MapPin, Users,
  ClipboardList, Search, UserRound, FileText, ShieldCheck, BookOpen, PhoneCall, Loader2, ChevronRight, Inbox
} from 'lucide-react';

// ── Status groups (same grouping as the My Requests page) ────────────────────
const PENDING = ['REPORTED'];
const ACTIVE = ['VERIFIED', 'ACKNOWLEDGED', 'ASSIGNED', 'IN_PROGRESS'];
const RESOLVED = ['RESOLVED'];

const STATUS_STYLE = {
  RESOLVED: { bg: 'var(--green-soft)', color: 'var(--green-text)', border: 'var(--border-green)' },
  CANCELLED: { bg: 'var(--surface-3)', color: 'var(--text-3)', border: 'var(--border)' },
  IN_PROGRESS: { bg: 'var(--royal-soft)', color: 'var(--royal-text)', border: 'var(--border-primary)' },
  ASSIGNED: { bg: 'var(--royal-soft)', color: 'var(--royal-text)', border: 'var(--border-primary)' },
  VERIFIED: { bg: 'var(--royal-soft)', color: 'var(--royal-text)', border: 'var(--border-primary)' },
  ACKNOWLEDGED: { bg: 'var(--royal-soft)', color: 'var(--royal-text)', border: 'var(--border-primary)' },
  DEFAULT: { bg: 'var(--amber-soft)', color: 'var(--amber-text)', border: 'var(--border-amber)' },
};
const SEVERITY_STYLE = {
  CRITICAL: { bg: 'var(--red-soft)', color: 'var(--red-text)', border: 'var(--border-critical)' },
  HIGH: { bg: 'var(--red-soft)', color: 'var(--red-text)', border: 'var(--border-red)' },
  MEDIUM: { bg: 'var(--amber-soft)', color: 'var(--amber-text)', border: 'var(--border-amber)' },
  LOW: { bg: 'var(--teal-soft)', color: 'var(--teal-text)', border: 'var(--border-teal)' },
};
const chip = (s) => ({
  background: s.bg, color: s.color, border: `1px solid ${s.border}`, display: 'inline-block',
  fontSize: 10, fontWeight: 700, padding: '3px 9px', borderRadius: 999, letterSpacing: '0.04em', textTransform: 'uppercase', whiteSpace: 'nowrap'
});

const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtTime = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

// Progress steps shown on the active-emergency card
const STEPS = [
  { label: 'Reported', done: () => true },
  { label: 'Verified', done: (s) => s !== 'REPORTED' },
  { label: 'Help assigned', done: (s) => ['ASSIGNED', 'IN_PROGRESS', 'RESOLVED'].includes(s) },
  { label: 'Resolved', done: (s) => s === 'RESOLVED' },
];

const card = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, boxShadow: 'var(--shadow-sm)' };

// Small read-only map with one pin (free Leaflet + OpenStreetMap)
function MiniMap({ lat, lng }) {
  const ref = useRef(null);
  useEffect(() => {
    let map; let dead = false;
    loadLeaflet().then((L) => {
      if (dead || !ref.current) return;
      map = L.map(ref.current, { zoomControl: false, scrollWheelZoom: false, dragging: false, attributionControl: true }).setView([lat, lng], 15);
      L.tileLayer(TILE_URL, { ...TILE_OPTIONS, attribution: TILE_ATTRIBUTION }).addTo(map);
      L.marker([lat, lng], { icon: pinIcon(L) }).addTo(map);
    }).catch(() => {});
    return () => { dead = true; if (map) map.remove(); };
  }, [lat, lng]);
  return <div ref={ref} style={{ height: '100%', minHeight: 200, background: 'var(--surface-3)', borderRadius: 12 }} />;
}

export default function CitizenDashboard() {
  const { user, navigateTo } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // All numbers come from the backend: the citizen's own request history
  useEffect(() => {
    api.getCitizenHistory()
      .then((data) => setItems(Array.isArray(data) ? data : data?.results || []))
      .catch(() => setError('Could not load your requests right now.'))
      .finally(() => setLoading(false));
  }, []);

  // Live: the Active Emergency card and the numbers follow status changes without a reload
  useAutoRefresh(() => {
    api.getCitizenHistory().then((data) => setItems(Array.isArray(data) ? data : data?.results || [])).catch(() => {});
  }, 8000);

  const counts = useMemo(() => ({
    total: items.length,
    active: items.filter((e) => ACTIVE.includes(e.status)).length,
    resolved: items.filter((e) => RESOLVED.includes(e.status)).length,
    pending: items.filter((e) => PENDING.includes(e.status)).length,
  }), [items]);

  // Newest first
  const sorted = useMemo(() => [...items].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)), [items]);
  // The request to feature: newest one that is still open (pending or active)
  const featured = sorted.find((e) => ACTIVE.includes(e.status) || PENDING.includes(e.status));
  const recent = sorted.slice(0, 5);

  const name = user?.first_name || user?.username || 'there';

  const quick = [
    { icon: <AlertTriangle size={20} />, label: 'Report Emergency', hint: 'Get help now', page: 'report', color: 'var(--red-text)', bg: 'var(--red-soft)' },
    { icon: <ClipboardList size={20} />, label: 'My Requests', hint: 'View and track', page: 'my-requests', color: 'var(--royal-text)', bg: 'var(--royal-soft)' },
    { icon: <Search size={20} />, label: 'Track a Report', hint: 'Use a tracking ID', page: 'guest-track', color: 'var(--teal-text)', bg: 'var(--teal-soft)' },
    { icon: <UserRound size={20} />, label: 'My Profile', hint: 'Update your details', page: 'profile', color: 'var(--violet-text)', bg: 'var(--violet-soft)' },
  ];

  const guides = [
    { icon: <BookOpen size={20} />, title: 'How to report', text: 'Pick a category, search the location or tap the map, describe the situation and submit. It takes under a minute.' },
    { icon: <ShieldCheck size={20} />, title: 'Stay safe while you wait', text: 'Move to a safe place, keep your phone charged and reachable, and follow instructions from responders.' },
    { icon: <PhoneCall size={20} />, title: 'Emergency numbers', text: 'National emergency 112, ambulance 108, fire 101, police 100. Call directly if life is in danger.' },
  ];

  return (
    <div className="animate-fade-in" style={{ background: 'var(--bg)', minHeight: '70vh', padding: '24px 20px 60px' }}>
      <div style={{ maxWidth: 1100, margin: '0 auto' }}>

        {/* Safety advisory banner */}
        <div role="note" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', background: 'var(--amber-soft)', border: '1px solid var(--border-amber)', color: 'var(--amber-text)', borderRadius: 12, padding: '12px 16px', fontSize: 13, marginBottom: 22 }}>
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
          <div><strong>Safety advisory:</strong> In a life-threatening emergency call 112 first, then submit a request here so coordinators can send local volunteers.</div>
        </div>

        {/* Welcome + main buttons */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap', marginBottom: 22 }}>
          <div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-3)', marginBottom: 6 }}>
              Citizen Portal &rsaquo; <span style={{ color: 'var(--teal-text)', fontWeight: 700 }}>Dashboard</span>
            </div>
            <h1 style={{ fontSize: 30, fontWeight: 800, color: 'var(--text)', margin: 0 }}>Welcome Back, {name}</h1>
            <p style={{ color: 'var(--text-2)', fontSize: 14, margin: '4px 0 0' }}>Here is an overview of your emergency requests and quick actions.</p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn-danger" onClick={() => navigateTo('report')} style={{ padding: '10px 16px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Plus size={15} /> Report New Emergency
            </button>
            <a href="tel:112" className="btn-dark" style={{ padding: '10px 16px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}>
              <Phone size={15} /> Call National SOS 112
            </a>
          </div>
        </div>

        {/* Summary cards (0 until the backend returns data) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 22 }}>
          <StatCard tone="total" icon={<ListChecks size={18} />} label="Total Requests" value={counts.total} hint="All requests you submitted" />
          <StatCard tone="active" icon={<Activity size={18} />} label="Active" value={counts.active} hint="Being handled right now" />
          <StatCard tone="resolved" icon={<CheckCircle2 size={18} />} label="Resolved" value={counts.resolved} hint="Completed rescue / aid" />
          <StatCard tone="pending" icon={<Hourglass size={18} />} label="Pending" value={counts.pending} hint="Awaiting coordinator review" />
        </div>

        {loading && <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-3)' }}><Loader2 className="spin" size={22} /></div>}
        {error && <div style={{ color: 'var(--red-text)', padding: '0 0 16px', fontSize: 13 }}>{error}</div>}

        {/* Active emergency card with map */}
        {!loading && (
          <div style={{ ...card, padding: 20, marginBottom: 22 }}>
            <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Activity size={18} style={{ color: 'var(--teal-text)' }} /> Active Emergency
            </div>
            {featured ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 20 }}>
                <div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                    <span style={chip(STATUS_STYLE[featured.status] || STATUS_STYLE.DEFAULT)}>{featured.status_display || featured.status}</span>
                    <span style={chip(SEVERITY_STYLE[featured.severity] || SEVERITY_STYLE.LOW)}>{featured.severity_display || featured.severity}</span>
                  </div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>{featured.emergency_type_display || featured.emergency_type}</div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--royal-text)', fontWeight: 700, margin: '2px 0 10px' }}>{featured.tracking_id}</div>
                  <div style={{ fontSize: 13, color: 'var(--text-2)', display: 'flex', gap: 6, alignItems: 'flex-start', marginBottom: 6 }}>
                    <MapPin size={14} style={{ marginTop: 2, flexShrink: 0 }} /> {featured.address || featured.landmark || 'Location not given'}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-2)', display: 'flex', gap: 6, alignItems: 'center', marginBottom: 16 }}>
                    <Users size={14} /> {featured.affected_people_count || 1} affected &middot; {fmtDate(featured.created_at)}, {fmtTime(featured.created_at)}
                  </div>
                  {/* Progress steps */}
                  <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
                    {STEPS.map((st) => {
                      const done = st.done(featured.status);
                      return (
                        <li key={st.label} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: done ? 'var(--text)' : 'var(--text-3)', fontWeight: done ? 700 : 500 }}>
                          <span style={{ width: 18, height: 18, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: done ? 'var(--teal)' : 'var(--surface-3)', color: '#fff', fontSize: 11 }}>{done ? '✓' : ''}</span>
                          {st.label}
                        </li>
                      );
                    })}
                  </ol>
                  {/* Opens this active request directly (full details, chat, calls, cancel) */}
                  <button className="btn-primary" onClick={() => navigateTo('request-details', { id: featured.id })} style={{ marginTop: 16, padding: '8px 16px', borderRadius: 8, fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    View Details <ChevronRight size={14} />
                  </button>
                </div>
                {featured.latitude !== null && featured.longitude !== null ? (
                  <MiniMap lat={Number(featured.latitude)} lng={Number(featured.longitude)} />
                ) : (
                  <div style={{ minHeight: 200, borderRadius: 12, background: 'var(--surface-2)', border: '1px dashed var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 16, color: 'var(--text-3)', fontSize: 13 }}>
                    <div><MapPin size={26} /><div style={{ marginTop: 6 }}>No map pin was saved for this request.</div></div>
                  </div>
                )}
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '28px 10px', color: 'var(--text-3)' }}>
                <ShieldCheck size={30} />
                <div style={{ fontWeight: 700, color: 'var(--text)', marginTop: 8 }}>No active emergency</div>
                <div style={{ fontSize: 13, marginTop: 2 }}>You have no open requests right now. Stay safe.</div>
              </div>
            )}
          </div>
        )}

        {/* Quick actions */}
        <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)', marginBottom: 12 }}>Quick Actions</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 26 }}>
          {quick.map((q) => (
            <button key={q.label} onClick={() => navigateTo(q.page)}
              // border takes the card's own colour on hover
              onMouseEnter={(e) => { e.currentTarget.style.borderColor = q.color; }}
              onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--border)'; }}
              style={{ ...card, padding: '16px 18px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left', font: 'inherit', transition: 'border-color .2s' }}>
              <span style={{ width: 42, height: 42, borderRadius: 12, background: q.bg, color: q.color, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{q.icon}</span>
              <span>
                <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{q.label}</span>
                <span style={{ display: 'block', fontSize: 12, color: 'var(--text-3)' }}>{q.hint}</span>
              </span>
            </button>
          ))}
        </div>

        {/* Recent requests */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)' }}>Recent Emergency Requests</div>
          <button onClick={() => navigateTo('my-requests')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--royal-text)', fontWeight: 700, fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            View all <ChevronRight size={14} />
          </button>
        </div>
        <div style={{ ...card, overflow: 'hidden', marginBottom: 28 }}>
          {recent.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--text-3)' }}>
              <Inbox size={28} />
              <div style={{ marginTop: 8, fontSize: 14 }}>No requests yet. Your submitted requests will appear here.</div>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 680 }}>
                <thead>
                  <tr style={{ background: 'var(--surface-2)', textAlign: 'left' }}>
                    {['Request ID', 'Emergency type', 'Date', 'Status', 'Actions'].map((h) => (
                      <th key={h} style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)', fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-3)' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {recent.map((e) => (
                    <tr key={e.id} style={{ borderTop: '1px solid var(--border)' }}>
                      <td style={{ padding: '14px 16px', fontFamily: 'var(--font-mono)', fontSize: 12, fontWeight: 700, color: 'var(--royal-text)', whiteSpace: 'nowrap' }}>{e.tracking_id}</td>
                      <td style={{ padding: '14px 16px' }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{e.emergency_type_display || e.emergency_type}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-3)' }}>{e.landmark || e.address || 'Location not given'}</div>
                      </td>
                      <td style={{ padding: '14px 16px', whiteSpace: 'nowrap', fontSize: 13, color: 'var(--text)' }}>{fmtDate(e.created_at)}</td>
                      <td style={{ padding: '14px 16px' }}><span style={chip(STATUS_STYLE[e.status] || STATUS_STYLE.DEFAULT)}>{e.status_display || e.status}</span></td>
                      <td style={{ padding: '14px 16px' }}>
                        <button className="btn-outline" onClick={() => navigateTo('my-requests')} style={{ padding: '7px 12px', borderRadius: 8, fontSize: 12, display: 'flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}>
                          <FileText size={13} /> View Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Guide cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
          {guides.map((g) => (
            <div key={g.title} style={{ ...card, padding: '18px 20px' }}>
              <div style={{ color: 'var(--royal-text)', marginBottom: 8 }}>{g.icon}</div>
              <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', marginBottom: 4 }}>{g.title}</div>
              <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.55 }}>{g.text}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}