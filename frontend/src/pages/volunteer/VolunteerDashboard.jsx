import React, { useEffect, useState } from 'react';
import useAutoRefresh from '../../hooks/useAutoRefresh.js';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import StatCard from '../../components/StatCard';
import { PAGE_MAX, STATUS_STYLE, SEVERITY_STYLE, chip, fmtDateTime } from '../../components/RequestParts.jsx';
import { EmptyState, Toast } from '../../components/admin/AdminParts.jsx';
import {
  AlertTriangle, ShieldCheck, Hourglass, XCircle, UserRound, ClipboardList, PhoneCall,
  BookOpen, Loader2, ToggleLeft, ToggleRight, Clock, Sparkles, Search, CheckCircle2, ChevronRight,
  MapPin, Radio, HeartHandshake, Activity, Compass, History,
} from 'lucide-react';

// Same visual language as the Citizen Dashboard (card shadow, radius, colours) so the two
// dashboards feel like one product even though a volunteer's data is completely different.
const card = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, boxShadow: 'var(--shadow-sm)' };

export default function VolunteerDashboard() {
  const { user, setUser, navigateTo } = useAuth();
  const [profile, setProfile] = useState(user);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [togglingAvailability, setTogglingAvailability] = useState(false);
  const [offers, setOffers] = useState([]);
  const [available, setAvailable] = useState([]);
  const [toast, setToast] = useState(null);

  // The profile endpoint is the single source of truth for is_verified / is_active / is_available —
  // reading it fresh (instead of trusting the possibly-stale `user` from login) means a volunteer who
  // gets approved/rejected while logged in still sees the correct state on their next visit.
  useEffect(() => {
    api.getProfile()
      .then((data) => setProfile(data))
      .catch(() => setError('Could not load your volunteer profile right now.'))
      .finally(() => setLoading(false));
    api.getMyOffers().then((data) => setOffers(data?.results || [])).catch(() => {});
    api.getAvailableEmergencies().then((data) => setAvailable(data?.results || [])).catch(() => {});
  }, []);

  // Live: new requests and the admin's decisions on my offers show up without a reload
  useAutoRefresh(() => {
    api.getMyOffers().then((data) => setOffers(data?.results || [])).catch(() => {});
    api.getAvailableEmergencies().then((data) => setAvailable(data?.results || [])).catch(() => {});
  }, 8000);

  // Once an Admin confirms an offer, the volunteer is assigned — there is no separate accept/reject
  // step after that (the offer itself was the volunteer saying "I can help"), so "active" here means
  // confirmed and not yet resolved, and "completed" means confirmed and the emergency was resolved.
  const confirmed = offers.filter((o) => o.status === 'CONFIRMED');
  const activeAssignments = confirmed.filter((o) => o.emergency.status !== 'RESOLVED' && o.emergency.status !== 'CANCELLED');
  const completedAssignments = confirmed.filter((o) => o.emergency.status === 'RESOLVED');
  const pendingOffers = offers.filter((o) => o.status === 'PENDING');
  const confirmedCount = confirmed.length;
  const pendingCount = pendingOffers.length;

  // A small, honest "Recent Activity" feed built from real offer history (no fabricated events).
  const recentActivity = [...offers]
    .sort((a, b) => new Date(b.decided_at || b.created_at) - new Date(a.decided_at || a.created_at))
    .slice(0, 5)
    .map((o) => {
      if (o.status === 'CONFIRMED') return { id: o.id, text: `Assigned to ${o.emergency.emergency_type_display || o.emergency.emergency_type}`, at: o.decided_at, icon: CheckCircle2, color: 'var(--green-text)' };
      if (o.status === 'DECLINED') return { id: o.id, text: `Offer not taken up for ${o.emergency.emergency_type_display || o.emergency.emergency_type}`, at: o.decided_at, icon: XCircle, color: 'var(--text-3)' };
      return { id: o.id, text: `Offered to help with ${o.emergency.emergency_type_display || o.emergency.emergency_type}`, at: o.created_at, icon: HeartHandshake, color: 'var(--royal-text)' };
    });

  const name = profile?.first_name || profile?.username || 'there';
  const skills = profile?.skills ? String(profile.skills).split(/[,;\n]/).map((x) => x.trim()).filter(Boolean) : [];
  const vehicles = profile?.vehicle_type ? String(profile.vehicle_type).split(',').map((x) => x.trim()).filter(Boolean) : [];

  const toggleAvailability = async () => {
    if (!profile || togglingAvailability) return;
    setTogglingAvailability(true);
    const next = !profile.is_available;
    try {
      const updated = await api.updateProfile({ is_available: next });
      setProfile(updated);
      setUser((u) => (u ? { ...u, is_available: next } : u));
      setToast({
        title: next ? 'Marked Available' : 'Marked Unavailable',
        message: next ? 'Coordinators can see you are ready for dispatch.' : 'You are temporarily hidden from active dispatch.',
        tone: 'success',
      });
    } catch {
      setToast({ title: 'Update Failed', message: 'Could not update availability. Please try again.', tone: 'error' });
    } finally {
      setTogglingAvailability(false);
    }
  };

  if (loading) {
    return (
      <div style={{ minHeight: '70vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Loader2 className="spin" size={24} />
      </div>
    );
  }

  // ── State 1: rejected — the account exists but the application was turned down ──
  if (profile && !profile.is_verified && !profile.is_active) {
    return (
      <div className="animate-fade-in" style={{ background: 'var(--bg)', minHeight: '70vh', padding: '24px 20px 60px' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto' }}>
          <div style={{ ...card, padding: 28, textAlign: 'center', border: '1px solid var(--border-red)' }}>
            <XCircle size={34} style={{ color: 'var(--red-text)' }} />
            <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text)', margin: '12px 0 4px' }}>Accreditation Not Approved</h1>
            <p style={{ color: 'var(--text-2)', fontSize: 14, maxWidth: 480, margin: '0 auto' }}>
              Your volunteer application could not be approved by an administrator.
            </p>
            {profile.block_reason && (
              <div style={{ background: 'var(--red-soft)', border: '1px solid var(--border-red)', color: 'var(--red-text)', borderRadius: 10, padding: '10px 14px', fontSize: 13, margin: '16px auto 0', maxWidth: 480, textAlign: 'left' }}>
                <strong>Reason:</strong> {profile.block_reason}
              </div>
            )}
            <p style={{ color: 'var(--text-3)', fontSize: 12.5, marginTop: 16 }}>
              If you believe this was a mistake, or your details have changed, please contact the ResQLink support team.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ── State 2: pending — waiting for an admin to approve the accreditation ──
  if (profile && !profile.is_verified && profile.is_active) {
    return (
      <div className="animate-fade-in" style={{ background: 'var(--bg)', minHeight: '70vh', padding: '24px 20px 60px' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto' }}>
          <div style={{ ...card, padding: 28, textAlign: 'center', border: '1px solid var(--border-amber)' }}>
            <Hourglass size={34} style={{ color: 'var(--amber-text)' }} />
            <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text)', margin: '12px 0 4px' }}>Welcome, {name}</h1>
            <p style={{ color: 'var(--text-2)', fontSize: 14, maxWidth: 480, margin: '0 auto' }}>
              Your volunteer application is under review. An administrator will verify your details before you can be assigned to emergencies.
            </p>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--amber-soft)', color: 'var(--amber-text)', border: '1px solid var(--border-amber)', borderRadius: 999, padding: '6px 14px', fontSize: 12.5, fontWeight: 700, marginTop: 16 }}>
              <Clock size={13} /> Waiting for approval
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── State 3: verified — the real dashboard ──
  return (
    <div className="animate-fade-in" style={{ background: 'var(--bg)', minHeight: '70vh', padding: '24px 20px 60px' }}>
      <div style={{ maxWidth: PAGE_MAX, margin: '0 auto' }}>

        {error && <div style={{ color: 'var(--red-text)', padding: '0 0 16px', fontSize: 13 }}>{error}</div>}

        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap', marginBottom: 22 }}>
          <div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-3)', marginBottom: 6 }}>
              Volunteer Portal &rsaquo; <span style={{ color: 'var(--teal-text)', fontWeight: 700 }}>Dashboard</span>
            </div>
            <h1 style={{ fontSize: 30, fontWeight: 800, color: 'var(--text)', margin: 0 }}>Welcome Back, {name}</h1>
            <p style={{ color: 'var(--text-2)', fontSize: 14, margin: '4px 0 0' }}>You are an accredited ResQLink volunteer. Here is your status overview.</p>
          </div>
          <button type="button" className="btn-outline" onClick={() => navigateTo('profile')} style={{ padding: '10px 16px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
            <UserRound size={15} /> My Profile
          </button>
        </div>

        {/* Stats: everything here is real account state, nothing fabricated */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 22 }}>
          <StatCard tone="total" icon={<Search size={18} />} label="Available Requests" value={available.length} hint="Open verified emergency requests" />
          <StatCard tone="active" icon={<Activity size={18} />} label="My Active Assignments" value={activeAssignments.length} hint="Emergencies currently assigned to you" />
          <StatCard tone="resolved" icon={<CheckCircle2 size={18} />} label="Completed Assignments" value={completedAssignments.length} hint="Successfully completed assignments" />
          <StatCard tone="pending" icon={<Hourglass size={18} />} label="Pending Responses" value={pendingCount} hint="Your offers awaiting Admin review" />
        </div>

        {/* Availability toggle — writes to the same profile endpoint the Citizen profile page uses */}
        <div style={{ ...card, padding: 20, marginBottom: 22, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--text)' }}>Deployment Availability</div>
            <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 2 }}>
              {profile.is_available
                ? 'Coordinators can currently consider you for new assignments.'
                : 'You will not be considered for new assignments until you turn this on.'}
            </div>
          </div>
          <button type="button" onClick={toggleAvailability} disabled={togglingAvailability}
            className={profile.is_available ? 'btn-success' : 'btn-outline'}
            style={{ padding: '10px 16px', borderRadius: 8, display: 'inline-flex', alignItems: 'center', gap: 8, whiteSpace: 'nowrap' }}>
            {profile.is_available ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}
            {togglingAvailability ? 'Updating…' : profile.is_available ? 'Available — tap to pause' : 'Unavailable — tap to go live'}
          </button>
        </div>

        {/* Main (left) + sidebar (right), matching the reference layout */}
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 320px', gap: 20, alignItems: 'start' }} className="vol-dash-grid">
          <style>{`@media (max-width: 960px) { .vol-dash-grid { grid-template-columns: 1fr !important; } }`}</style>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minWidth: 0 }}>
            {/* My Active Assignments */}
            <div style={{ ...card, padding: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Radio size={16} style={{ color: 'var(--teal-text)' }} /> My Active Assignments
                </div>
                <button type="button" onClick={() => navigateTo('volunteer-my-assignments')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--royal-text)', fontWeight: 700, fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  View All Assignments <ChevronRight size={13} />
                </button>
              </div>
              {activeAssignments.length === 0 ? (
                <EmptyState icon={Radio} text="No active assignments right now." />
              ) : (
                <div style={{ display: 'grid', gap: 10 }}>
                  {activeAssignments.slice(0, 3).map((o) => {
                    const e = o.emergency;
                    return (
                      <div key={o.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 10, background: 'var(--surface-2)', border: '1px solid var(--border)', flexWrap: 'wrap' }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                            <span style={chip(STATUS_STYLE[e.status] || STATUS_STYLE.DEFAULT)}>{e.status_display || e.status}</span>
                            <span style={chip(SEVERITY_STYLE[e.severity] || SEVERITY_STYLE.LOW)}>{e.severity_display || e.severity}</span>
                          </div>
                          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{e.emergency_type_display || e.emergency_type}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-3)', display: 'flex', gap: 5, alignItems: 'center', marginTop: 2 }}>
                            <MapPin size={11} /> {e.landmark || e.address || 'Location not given'}
                          </div>
                        </div>
                        <button type="button" className="btn-outline" onClick={() => navigateTo('volunteer-available-details', { id: e.id })}
                          style={{ padding: '8px 12px', borderRadius: 8, fontSize: 12.5, whiteSpace: 'nowrap' }}>
                          View Details
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Available Emergency Requests (preview) */}
            <div style={{ ...card, padding: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Compass size={16} style={{ color: 'var(--royal-text)' }} /> Available Emergency Requests
                </div>
                <button type="button" onClick={() => navigateTo('volunteer-available')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--royal-text)', fontWeight: 700, fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  View All Requests <ChevronRight size={13} />
                </button>
              </div>
              {available.length === 0 ? (
                <EmptyState icon={Compass} text="There are no open emergency requests right now." />
              ) : (
                <div style={{ display: 'grid', gap: 10 }}>
                  {available.slice(0, 3).map((e) => (
                    <div key={e.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 10, background: 'var(--surface-2)', border: '1px solid var(--border)', flexWrap: 'wrap' }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                          <span style={chip(SEVERITY_STYLE[e.severity] || SEVERITY_STYLE.LOW)}>{e.severity_display || e.severity}</span>
                          <span style={{ fontSize: 11, color: 'var(--text-3)' }}>{fmtDateTime(e.created_at)}</span>
                        </div>
                        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{e.title}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-3)', display: 'flex', gap: 5, alignItems: 'center', marginTop: 2 }}>
                          <MapPin size={11} /> {e.landmark || e.address || 'Location not given'}
                        </div>
                      </div>
                      <button type="button" className="btn-dark" onClick={() => navigateTo('volunteer-available-details', { id: e.id })}
                        style={{ padding: '8px 12px', borderRadius: 8, fontSize: 12.5, whiteSpace: 'nowrap' }}>
                        View Details
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minWidth: 0 }}>
            {/* Quick Actions */}
            <div style={{ ...card, padding: 20 }}>
              <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--text)', marginBottom: 14 }}>Quick Actions</div>
              <div style={{ display: 'grid', gap: 8 }}>
                {[
                  { icon: <Search size={15} />, label: 'Browse Available Requests', page: 'volunteer-available' },
                  { icon: <ClipboardList size={15} />, label: 'My Assignments', page: 'volunteer-my-assignments' },
                  { icon: <History size={15} />, label: 'Task History', page: 'volunteer-my-assignments', params: { tab: 'HISTORY' } },
                  { icon: <UserRound size={15} />, label: 'Volunteer Profile', page: 'profile' },
                ].map((q) => (
                  <button key={q.label} type="button" className="btn-outline" onClick={() => navigateTo(q.page, q.params)}
                    style={{ padding: '10px 12px', borderRadius: 8, fontSize: 13, display: 'flex', alignItems: 'center', gap: 9, justifyContent: 'flex-start' }}>
                    {q.icon} {q.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Recent Activity — built from your own offer history, nothing fabricated */}
            <div style={{ ...card, padding: 20 }}>
              <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--text)', marginBottom: 14 }}>Recent Activity</div>
              {recentActivity.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text-3)' }}>No activity yet.</div>
              ) : (
                <div style={{ display: 'grid', gap: 12 }}>
                  {recentActivity.map((a) => {
                    const Icon = a.icon;
                    return (
                      <div key={a.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                        <Icon size={15} style={{ color: a.color, marginTop: 2, flexShrink: 0 }} />
                        <div>
                          <div style={{ fontSize: 12.5, color: 'var(--text)' }}>{a.text}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 1 }}>{fmtDateTime(a.at)}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Safety / support — static, real content only (no messaging backend exists yet) */}
            <div style={{ ...card, padding: 20 }}>
              <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--text)', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 7 }}>
                <PhoneCall size={16} style={{ color: 'var(--royal-text)' }} /> Emergency Numbers
              </div>
              <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.6 }}>National emergency 112, ambulance 108, fire 101, police 100.</div>
            </div>
          </div>
        </div>

        {/* Your details */}
        <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)', margin: '26px 0 12px' }}>Your Volunteer Details</div>
        <div style={{ ...card, padding: 20, marginBottom: 26, display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
          <div>
            <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.06em', color: 'var(--text-3)', textTransform: 'uppercase', marginBottom: 6 }}>Skills</div>
            {skills.length ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {skills.map((s) => (
                  <span key={s} style={{ fontSize: 12, fontWeight: 600, padding: '4px 10px', borderRadius: 8, background: 'var(--teal-soft)', color: 'var(--teal-text)', border: '1px solid var(--border-teal)' }}>{s}</span>
                ))}
              </div>
            ) : <div style={{ fontSize: 13, color: 'var(--text-3)' }}>None listed</div>}
          </div>
          <div>
            <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.06em', color: 'var(--text-3)', textTransform: 'uppercase', marginBottom: 6 }}>Vehicles</div>
            {vehicles.length ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {vehicles.map((v) => (
                  <span key={v} style={{ fontSize: 12, fontWeight: 600, padding: '4px 10px', borderRadius: 8, background: 'var(--royal-soft)', color: 'var(--royal-text)', border: '1px solid var(--border-primary)' }}>{v}</span>
                ))}
              </div>
            ) : <div style={{ fontSize: 13, color: 'var(--text-3)' }}>None listed</div>}
          </div>
          <div>
            <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.06em', color: 'var(--text-3)', textTransform: 'uppercase', marginBottom: 6 }}>Experience Notes</div>
            <div style={{ fontSize: 13, color: profile.experience_notes ? 'var(--text)' : 'var(--text-3)' }}>{profile.experience_notes || 'None provided'}</div>
          </div>
        </div>

        {/* Guide cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
          <div style={{ ...card, padding: '18px 20px' }}>
            <div style={{ color: 'var(--royal-text)', marginBottom: 8 }}><BookOpen size={20} /></div>
            <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', marginBottom: 4 }}>Stay reachable</div>
            <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.55 }}>Keep your phone number and availability toggle up to date so coordinators can reach you quickly.</div>
          </div>
          <div style={{ ...card, padding: '18px 20px' }}>
            <div style={{ color: 'var(--royal-text)', marginBottom: 8 }}><AlertTriangle size={20} /></div>
            <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', marginBottom: 4 }}>Your own safety first</div>
            <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.55 }}>Never respond to a situation beyond your training. Follow coordinator instructions and local authorities.</div>
          </div>
        </div>
      </div>
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </div>
  );
}