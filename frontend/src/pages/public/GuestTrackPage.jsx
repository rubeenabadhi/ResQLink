import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../api/client.js';

// ── Inline SVG Icons ────────────────────────────────────────────────────────
const SearchIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
  </svg>
);
const MapPinIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>
  </svg>
);
const ClockIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
  </svg>
);
const ShieldIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
  </svg>
);
const ArrowLeftIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>
  </svg>
);

const STATUS_STEPS = ['PENDING', 'ACTIVE', 'ASSIGNED', 'RESOLVED'];
const STATUS_CONFIG = {
  PENDING:   { label: 'Pending Review', color: 'var(--amber-text)', bg: 'var(--amber-soft)', desc: 'Your report has been received and is awaiting dispatch.' },
  ACTIVE:    { label: 'Active',         color: 'var(--royal-text)', bg: 'var(--royal-soft)', desc: 'First responders have been notified and are mobilizing.' },
  ASSIGNED:  { label: 'Assigned',       color: 'var(--violet-text)', bg: 'var(--violet-soft)', desc: 'A response team has been assigned to your location.' },
  RESOLVED:  { label: 'Resolved',       color: 'var(--teal-text)', bg: 'var(--teal-soft)', desc: 'The emergency has been successfully handled.' },
  CANCELLED: { label: 'Cancelled',      color: 'var(--red-text)', bg: 'var(--red-soft)', desc: 'This emergency report was cancelled.' },
};

function StatusTimeline({ currentStatus }) {
  const currentIdx = STATUS_STEPS.indexOf(currentStatus);
  const isCancelled = currentStatus === 'CANCELLED';

  return (
    <div style={{ padding: '24px 0' }}>
      {isCancelled ? (
        <div style={{ textAlign: 'center', padding: 24 }}>
          <div style={{ fontSize: 40, marginBottom: 8 }}>❌</div>
          <div style={{ fontWeight: 700, color: 'var(--red-text)' }}>Report Cancelled</div>
          <div style={{ fontSize: 13, color: 'var(--text-3)', marginTop: 6 }}>This emergency report has been cancelled.</div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
          {STATUS_STEPS.map((step, idx) => {
            const done = idx <= currentIdx;
            const active = idx === currentIdx;
            const cfg = STATUS_CONFIG[step];
            return (
              <div key={step} style={{ display: 'flex', gap: 16, position: 'relative' }}>
                {/* Connector line */}
                {idx < STATUS_STEPS.length - 1 && (
                  <div style={{
                    position: 'absolute', left: 15, top: 32, bottom: -8, width: 2,
                    background: idx < currentIdx ? cfg.color : '#e2e8f0', zIndex: 0
                  }} />
                )}
                {/* Circle */}
                <div style={{
                  width: 32, height: 32, borderRadius: '50%', flexShrink: 0,
                  background: done ? cfg.color : '#f1f5f9',
                  border: active ? `3px solid ${cfg.color}` : done ? 'none' : '2px solid var(--border)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: done ? '#fff' : 'var(--text-3)', fontSize: 12, fontWeight: 700, zIndex: 1,
                  boxShadow: active ? `0 0 0 4px ${cfg.color}25` : 'none',
                  transition: 'all 0.3s'
                }}>
                  {done ? (active ? '◉' : '✓') : idx + 1}
                </div>
                {/* Text */}
                <div style={{ paddingBottom: 24 }}>
                  <div style={{ fontWeight: 700, fontSize: 14, color: done ? 'var(--text)' : 'var(--text-3)', marginTop: 6 }}>
                    {cfg.label}
                    {active && (
                      <span style={{
                        marginLeft: 8, fontSize: 11, background: cfg.color, color: '#fff',
                        padding: '2px 8px', borderRadius: 20
                      }}>Current</span>
                    )}
                  </div>
                  {active && (
                    <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 4, lineHeight: 1.5 }}>
                      {cfg.desc}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function GuestTrackPage({ trackingId: initTrackingId, guestToken: initGuestToken }) {
  const { navigateTo, user } = useAuth();
  // Logged-in users only need the Tracking ID (the server checks the report is theirs)
  const needsToken = !user;
  const [trackingId, setTrackingId] = useState(initTrackingId || '');
  const [guestToken, setGuestToken] = useState(initGuestToken || '');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [autoLoaded, setAutoLoaded] = useState(false);

  // Auto-track if params were passed in
  useEffect(() => {
    if (initTrackingId && initGuestToken && !autoLoaded) {
      setAutoLoaded(true);
      handleTrack(null, initTrackingId, initGuestToken);
    }
  }, []);

  async function handleTrack(e, tid = trackingId, gtoken = guestToken) {
    if (e) e.preventDefault();
    if (!tid.trim()) return setError('Please enter the Tracking ID.');
    if (needsToken && !gtoken.trim()) return setError('Both Tracking ID and Guest Token are required.');
    setError('');
    setLoading(true);
    setResult(null);
    try {
      const data = await api.trackGuestEmergency(tid.trim(), needsToken ? gtoken.trim() : '');
      setResult(data);
    } catch (err) {
      const msg = err?.detail || err?.error || 'Could not find this report. Please check your Tracking ID and Token.';
      setError(typeof msg === 'string' ? msg : 'Report not found.');
    } finally {
      setLoading(false);
    }
  }

  const statusCfg = result ? (STATUS_CONFIG[result.status] || STATUS_CONFIG.PENDING) : null;

  return (
    <div style={{
      minHeight: '100vh', background: 'var(--surface-2)',
      fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif"
    }}>
      {/* Header bar */}
      <div style={{
        background: 'var(--navy)', borderBottom: '1px solid rgba(255,255,255,0.08)',
        padding: '16px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{
            width: 34, height: 34, background: 'linear-gradient(135deg, var(--red), var(--red-hover))',
            borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff'
          }}>
            <ShieldIcon />
          </span>
          <div>
            <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 9, color: 'var(--red-text)', letterSpacing: '0.12em' }}>
              RESQNET • TRACKING
            </div>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#fff' }}>Emergency Tracker</div>
          </div>
        </div>
        <button onClick={() => navigateTo('home')} style={{
          display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px',
          background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: 8, color: '#e2e8f0', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit'
        }}>
          <ArrowLeftIcon /> Back to Home
        </button>
      </div>

      <div style={{ maxWidth: 640, margin: '40px auto', padding: '0 24px' }}>
        {/* Search form */}
        <div style={{
          background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 18,
          padding: '28px 28px', boxShadow: '0 4px 20px rgba(0,0,0,0.05)', marginBottom: 24
        }}>
          <div style={{ marginBottom: 20 }}>
            <span style={{
              fontFamily: "'JetBrains Mono', monospace", fontSize: 10, fontWeight: 700,
              color: 'var(--red-text)', letterSpacing: '0.12em', textTransform: 'uppercase'
            }}>
              Track Report Status
            </span>
            <h2 style={{ fontSize: 20, fontWeight: 800, color: 'var(--text)', marginTop: 4 }}>
              Enter Your Report Details
            </h2>
            <p style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 6, lineHeight: 1.6 }}>
              {needsToken ? 'Use the Tracking ID and Guest Token from your emergency submission confirmation.' : 'Enter the Tracking ID of one of your own reports. No token is needed because you are logged in.'}
            </p>
          </div>

          <form onSubmit={handleTrack} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', display: 'block', marginBottom: 6 }}>
                Tracking ID
              </label>
              <div style={{ position: 'relative' }}>
                <span style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }}>
                  <SearchIcon />
                </span>
                <input
                  type="text"
                  value={trackingId}
                  onChange={e => setTrackingId(e.target.value)}
                  placeholder="e.g. TRK-2024-XXXXXX"
                  style={{
                    width: '100%', padding: '12px 14px 12px 42px',
                    border: '1.5px solid var(--border)', borderRadius: 10, fontSize: 14,
                    fontFamily: "'JetBrains Mono', monospace", outline: 'none', background: 'var(--surface-2)',
                    boxSizing: 'border-box'
                  }}
                  onFocus={e => e.target.style.borderColor = 'var(--border-critical)'}
                  onBlur={e => e.target.style.borderColor = 'var(--border)'}
                />
              </div>
            </div>

            {needsToken && (
            <div>
              <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', display: 'block', marginBottom: 6 }}>
                Guest Token
              </label>
              <input
                type="text"
                value={guestToken}
                onChange={e => setGuestToken(e.target.value)}
                placeholder="Your unique guest access token"
                style={{
                  width: '100%', padding: '12px 14px',
                  border: '1.5px solid var(--border)', borderRadius: 10, fontSize: 13,
                  fontFamily: "'JetBrains Mono', monospace", outline: 'none', background: 'var(--surface-2)',
                  boxSizing: 'border-box'
                }}
                onFocus={e => e.target.style.borderColor = 'var(--border-critical)'}
                onBlur={e => e.target.style.borderColor = 'var(--border)'}
              />
            </div>
            )}

            {error && (
              <div style={{
                background: 'var(--red-soft)', border: '1px solid var(--border-red)', borderRadius: 10,
                padding: '10px 14px', fontSize: 13, color: 'var(--red-text)'
              }}>
                ⚠ {error}
              </div>
            )}

            <button type="submit" disabled={loading} style={{
              padding: '13px 20px', background: loading ? 'var(--text-3)' : 'linear-gradient(135deg, var(--red), var(--red-hover))',
              color: '#fff', border: 'none', borderRadius: 10, fontSize: 14, fontWeight: 700,
              cursor: loading ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8
            }}>
              {loading ? (
                <>
                  <div style={{ width: 16, height: 16, border: '2px solid rgba(255,255,255,0.4)', borderTopColor: '#fff', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                  Locating...
                </>
              ) : (
                <>🔍 Track Emergency</>
              )}
            </button>
          </form>
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>

        {/* Result card */}
        {result && (
          <div style={{
            background: 'var(--surface)', border: `2px solid ${statusCfg.color}30`,
            borderRadius: 18, overflow: 'hidden', boxShadow: '0 8px 30px rgba(0,0,0,0.08)'
          }}>
            {/* Status header */}
            <div style={{
              background: `linear-gradient(135deg, ${statusCfg.color}15, ${statusCfg.color}08)`,
              borderBottom: `1px solid ${statusCfg.color}20`, padding: '20px 24px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <span style={{
                    fontFamily: "'JetBrains Mono', monospace", fontSize: 10, fontWeight: 700,
                    color: 'var(--text-3)', letterSpacing: '0.12em'
                  }}>
                    TRACKING ID
                  </span>
                  <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 15, fontWeight: 700, color: 'var(--text)', marginTop: 2 }}>
                    {result.tracking_id}
                  </div>
                </div>
                <div style={{
                  padding: '6px 16px', background: statusCfg.color, color: '#fff',
                  borderRadius: 20, fontSize: 13, fontWeight: 700
                }}>
                  {statusCfg.label}
                </div>
              </div>
            </div>

            {/* Details */}
            <div style={{ padding: '20px 24px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
                <div>
                  <span style={{ fontSize: 11, color: 'var(--text-3)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Category</span>
                  <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', marginTop: 4 }}>
                    {result.category?.name || result.category || '—'}
                  </div>
                </div>
                <div>
                  <span style={{ fontSize: 11, color: 'var(--text-3)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Severity</span>
                  <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', marginTop: 4 }}>
                    {result.severity_level || '—'}
                  </div>
                </div>
                {result.location_text && (
                  <div style={{ gridColumn: '1/-1' }}>
                    <span style={{ fontSize: 11, color: 'var(--text-3)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Location</span>
                    <div style={{ fontSize: 14, color: 'var(--text)', marginTop: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <MapPinIcon />{result.location_text}
                    </div>
                  </div>
                )}
                {result.description && (
                  <div style={{ gridColumn: '1/-1' }}>
                    <span style={{ fontSize: 11, color: 'var(--text-3)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Description</span>
                    <div style={{ fontSize: 13, color: 'var(--text)', marginTop: 4, lineHeight: 1.6 }}>{result.description}</div>
                  </div>
                )}
                <div>
                  <span style={{ fontSize: 11, color: 'var(--text-3)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Reported</span>
                  <div style={{ fontSize: 13, color: 'var(--text)', marginTop: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <ClockIcon />
                    {new Date(result.created_at).toLocaleString('en-IN', {
                      day: 'numeric', month: 'short', year: 'numeric',
                      hour: '2-digit', minute: '2-digit'
                    })}
                  </div>
                </div>
              </div>

              {/* Timeline */}
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 20 }}>
                <span style={{
                  fontFamily: "'JetBrains Mono', monospace", fontSize: 10, fontWeight: 700,
                  color: 'var(--text-3)', letterSpacing: '0.12em'
                }}>
                  RESPONSE TIMELINE
                </span>
                <StatusTimeline currentStatus={result.status} />
              </div>

              {/* Status updates */}
              {result.status_updates?.length > 0 && (
                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 20 }}>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, fontWeight: 700, color: 'var(--text-3)', letterSpacing: '0.12em' }}>
                    DISPATCHER NOTES
                  </span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
                    {result.status_updates.map((upd, i) => (
                      <div key={i} style={{
                        background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 10, padding: '12px 14px'
                      }}>
                        <div style={{ fontSize: 12, color: 'var(--text-3)', marginBottom: 4 }}>
                          {new Date(upd.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                          {upd.new_status && (
                            <span style={{ marginLeft: 8, fontWeight: 600, color: 'var(--text)' }}>→ {upd.new_status}</span>
                          )}
                        </div>
                        {upd.note && <div style={{ fontSize: 13, color: 'var(--text)' }}>{upd.note}</div>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Info box */}
        {!result && !loading && (
          <div style={{
            background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14,
            padding: '20px 24px', display: 'flex', gap: 14, alignItems: 'flex-start'
          }}>
            <span style={{ fontSize: 24, flexShrink: 0 }}>ℹ️</span>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text)', marginBottom: 6 }}>
                Where to find your Tracking ID?
              </div>
              <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.7 }}>
                When you submit an emergency report as a guest, you receive a <strong>Tracking ID</strong> and a <strong>Guest Token</strong>.
                Keep these safe — they are your only way to track the status of your report.
                If you have an account, <button onClick={() => navigateTo('login')} style={{
                  background: 'none', border: 'none', color: 'var(--red-text)', fontSize: 13,
                  cursor: 'pointer', fontWeight: 600, textDecoration: 'underline', padding: 0
                }}>log in</button> to see all your reports in the dashboard.
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}