import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../api/client.js';
import {
  PAGE_MAX, STATUS_STYLE, SEVERITY_STYLE, chip, fmtDateTime, RequestStyles, Panel, Field,
  buildSteps, HorizontalTimeline, LocationPanel, TeamPanel, CommunicationPanel, UpdatesList,
} from '../../components/RequestParts';
import { Search, Loader2, AlertTriangle } from 'lucide-react';

const REFRESH_MS = 30000;                                  // re-check the status every 30 seconds
const FINISHED = ['RESOLVED', 'CANCELLED'];                // no more refreshing after these

// Track one report by Tracking ID. Guests also need their Guest Token; a logged-in owner needs only the ID.
export default function GuestTrackPage({ trackingId: initTrackingId, guestToken: initGuestToken }) {
  const { navigateTo, user } = useAuth();
  const needsToken = !user;
  const [trackingId, setTrackingId] = useState(initTrackingId || '');
  const [guestToken, setGuestToken] = useState(initGuestToken || '');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const lookup = useRef({ tid: '', token: '' });          // what the current result was loaded with

  // Fetch the report. `silent` = background refresh (no spinner, keeps the old result on error)
  async function load(tid, token, silent = false) {
    if (!silent) { setError(''); setLoading(true); }
    try {
      const data = await api.trackGuestEmergency(tid.trim(), needsToken ? token.trim() : '');
      lookup.current = { tid, token };
      setResult(data);
    } catch (err) {
      if (!silent) {
        setResult(null);
        const msg = err?.detail || err?.error || err?.message;
        setError(typeof msg === 'string' && msg ? msg : 'Could not find this report. Check your Tracking ID and token.');
      }
    } finally { if (!silent) setLoading(false); }
  }

  function submit(e) {
    e.preventDefault();
    if (!trackingId.trim()) return setError('Please enter the Tracking ID.');
    if (needsToken && !guestToken.trim()) return setError('Both the Tracking ID and the Guest Token are required.');
    load(trackingId, guestToken);
  }

  // Open the result straight away when we arrive from the success popup / My Requests
  useEffect(() => {
    if (initTrackingId && (initGuestToken || user)) load(initTrackingId, initGuestToken || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live refresh while the request is still open
  useEffect(() => {
    if (!result || FINISHED.includes(result.status)) return undefined;
    const timer = setInterval(() => load(lookup.current.tid, lookup.current.token, true), REFRESH_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result?.status, result?.tracking_id]);

  const steps = useMemo(() => (result ? buildSteps(result.status, result.status_history, result.created_at) : []), [result]);
  const live = result && !FINISHED.includes(result.status);

  return (
    <div style={{ background: 'var(--bg)', minHeight: '70vh', padding: '28px 20px 60px' }}>
      <RequestStyles />
      <div style={{ maxWidth: PAGE_MAX, margin: '0 auto' }}>
        {/* Title row */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap', marginBottom: 20 }}>
          <div>
            <h1 style={{ fontSize: 28, fontWeight: 800, color: 'var(--text)', margin: 0 }}>Track Emergency Request</h1>
            <p style={{ color: 'var(--text-2)', fontSize: 14, margin: '4px 0 0' }}>Follow the progress of your request in real time.</p>
          </div>
          {result && (
            <div style={{ textAlign: 'right' }}>
              <div className="font-mono" style={{ fontSize: 14, fontWeight: 700, color: 'var(--royal-text)' }}>{result.tracking_id}</div>
              <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', marginTop: 6 }}>
                <span style={chip(STATUS_STYLE[result.status] || STATUS_STYLE.DEFAULT)}>{result.status_display}</span>
                <span style={chip(SEVERITY_STYLE[result.severity] || SEVERITY_STYLE.LOW)}>{result.severity_display}</span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 6 }}>
                Submitted {fmtDateTime(result.created_at)} · Updated {fmtDateTime(result.updated_at)}
                {live && <span style={{ color: 'var(--green-text)', fontWeight: 700 }}> · Live</span>}
              </div>
            </div>
          )}
        </div>

        {/* Search form */}
        <Panel style={{ marginBottom: 20 }}>
          <form onSubmit={submit} style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div style={{ flex: '1 1 240px' }}>
              <label htmlFor="trk" style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-2)', marginBottom: 6 }}>Tracking ID</label>
              <div style={{ position: 'relative' }}>
                <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }} />
                <input id="trk" className="input-field font-mono" value={trackingId} onChange={(e) => setTrackingId(e.target.value)} placeholder="e.g. REQ-2026-XXXXXX" style={{ paddingLeft: 36 }} />
              </div>
            </div>
            {needsToken && (
              <div style={{ flex: '1 1 240px' }}>
                <label htmlFor="gtk" style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-2)', marginBottom: 6 }}>Guest Token</label>
                <input id="gtk" className="input-field font-mono" value={guestToken} onChange={(e) => setGuestToken(e.target.value)} placeholder="Your secret tracking code" />
              </div>
            )}
            <button type="submit" className="btn-primary" disabled={loading} style={{ padding: '11px 20px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
              {loading ? <Loader2 className="spin" size={16} /> : <Search size={16} />} Track
            </button>
          </form>
          <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 10 }}>
            {needsToken
              ? 'Use the Tracking ID and Guest Token shown when you submitted the request.'
              : 'You are logged in, so the Tracking ID is enough for your own requests.'}
            {needsToken && <> Have an account? <button type="button" onClick={() => navigateTo('login')} style={{ background: 'none', border: 'none', color: 'var(--royal-text)', fontWeight: 700, cursor: 'pointer', padding: 0, fontSize: 12 }}>Log in</button></>}
          </div>
          {error && (
            <div role="alert" style={{ marginTop: 12, display: 'flex', gap: 8, alignItems: 'center', background: 'var(--red-soft)', border: '1px solid var(--border-red)', borderRadius: 10, padding: '10px 14px', fontSize: 13, color: 'var(--red-text)' }}>
              <AlertTriangle size={15} /> {error}
            </div>
          )}
        </Panel>

        {result && (
          <>
            <Panel title="Request Progress" style={{ marginBottom: 20 }}>
              <HorizontalTimeline steps={steps} />
              {result.status === 'CANCELLED' && <div style={{ marginTop: 12, fontSize: 13, color: 'var(--red-text)', fontWeight: 700 }}>This request was cancelled.</div>}
            </Panel>

            <div className="rq-grid">
              <div className="rq-col">
                <LocationPanel address={result.address} landmark={result.landmark} latitude={result.latitude} longitude={result.longitude} />
                <Panel title="Recent Status Updates"><UpdatesList history={result.status_history} /></Panel>
              </div>
              <div className="rq-col">
                <Panel title="Request Summary">
                  <div style={{ display: 'grid', gap: 12 }}>
                    <Field label="Emergency Type">{result.emergency_type_display}</Field>
                    <Field label="People Affected">{String(result.affected_people_count || 1)}</Field>
                  </div>
                </Panel>
                <TeamPanel status={result.status} volunteer={result.assigned_volunteer} />
                <CommunicationPanel status={result.status} />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}