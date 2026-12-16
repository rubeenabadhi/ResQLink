import React, { useState, useEffect, useMemo, useRef } from 'react';
import useAutoRefresh from '../../hooks/useAutoRefresh.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../api/client.js';
import {
  PAGE_MAX, STATUS_STYLE, SEVERITY_STYLE, chip, fmtDateTime, RequestStyles, Panel, Field,
  buildSteps, HorizontalTimeline, LocationPanel, TeamPanel, UpdatesList,
} from '../../components/RequestParts';
import CallButtons from '../../components/CallButtons';
import ChatPopup from '../../components/ChatPopup';
import CancelRequestDialog from '../../components/CancelRequestDialog';
import { Toast } from '../../components/admin/AdminParts.jsx';
import { Search, Loader2, AlertTriangle, Lock, Copy, Printer, RefreshCw } from 'lucide-react';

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
  const [chatKey, setChatKey] = useState(0);
  const [copied, setCopied] = useState(false);
  const [askCancel, setAskCancel] = useState(false);   // Yes/No pop-up for cancelling
  const [toast, setToast] = useState(null);            // success / error message
  const lookup = useRef({ tid: '', token: '' });          // what the current result was loaded with

  const copyId = (text) => {
    navigator.clipboard?.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  // Fetch the report. `silent` = background refresh (no spinner, keeps the old result on error)
  async function load(tid, token, silent = false) {
    if (!silent) { setError(''); setLoading(true); }
    try {
      const data = await api.trackGuestEmergency(tid.trim(), needsToken ? token.trim() : '');
      lookup.current = { tid, token };
      // The API wraps the request as { tracking_id, status, data: {...} }; unwrap it so address, map pin,
      // type, people count, updates and the assigned volunteer are all available to the page below
      setResult(data && data.data ? { ...data.data, tracking_id: data.tracking_id || data.data.tracking_id } : data);
    } catch (err) {
      if (!silent) {
        setResult(null);
        const msg = err?.detail || err?.error || err?.message;
        setError(typeof msg === 'string' && msg ? msg : 'Could not find this report. Check your Tracking ID and token.');
      }
    } finally { if (!silent) setLoading(false); }
  }

  // Guest withdraws the request (the pop-up shows the error if it fails)
  async function cancelRequest(reason) {
    await api.guestCancelEmergency({ tracking_id: result.tracking_id, token: guestToken.trim(), reason });
    setAskCancel(false);
    setToast({ title: 'Request cancelled', tone: 'success', message: 'Your request was cancelled. No help will be sent for it.' });
    load(lookup.current.tid, lookup.current.token, true);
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
  // Keep the page live: status, team and updates refresh on their own while the request is open
  useAutoRefresh(() => { const l = lookup.current; if (l && l.tid) load(l.tid, l.token, true); }, 6000, !!live);

  return (
    <div className="rq-green" style={{ background: 'var(--bg)', minHeight: '70vh', padding: '28px 20px 60px' }}>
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
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <span className="font-mono" style={{ fontSize: 14, fontWeight: 700, color: 'var(--royal-text)' }}>{result.tracking_id}</span>
                <button type="button" className="btn-outline no-print" onClick={() => copyId(result.tracking_id)}
                  style={{ padding: '4px 8px', minHeight: 26, borderRadius: 6, fontSize: 11.5, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Copy size={12} /> {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', marginTop: 6 }}>
                <span style={chip(STATUS_STYLE[result.status] || STATUS_STYLE.DEFAULT)}>{result.status_display}</span>
                <span style={chip(SEVERITY_STYLE[result.severity] || SEVERITY_STYLE.LOW)}>{result.severity_display}</span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 6 }}>
                Submitted {fmtDateTime(result.created_at)} · Updated {fmtDateTime(result.updated_at)}
                {live && <span style={{ color: 'var(--green-text)', fontWeight: 700 }}> · Live</span>}
              </div>
              <div className="no-print" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 8 }}>
                <button type="button" className="btn-outline" onClick={() => load(lookup.current.tid, lookup.current.token)}
                  style={{ padding: '5px 10px', minHeight: 30, borderRadius: 7, fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <RefreshCw size={12} /> Refresh
                </button>
                <button type="button" className="btn-outline" onClick={() => window.print()}
                  style={{ padding: '5px 10px', minHeight: 30, borderRadius: 7, fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Printer size={12} /> Print
                </button>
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
                    {result.description && <Field label="Situation">{result.description}</Field>}
                    {(result.requires_ambulance || result.requires_fire_service || result.requires_police) && (
                      <Field label="Services Requested">
                        {[result.requires_ambulance && 'Ambulance', result.requires_fire_service && 'Fire service', result.requires_police && 'Police'].filter(Boolean).join(' · ')}
                      </Field>
                    )}
                  </div>
                  {needsToken && live && (
                    <>
                      <button type="button" className="btn-danger no-print" disabled={result.status === 'IN_PROGRESS'} onClick={() => setAskCancel(true)}
                        title={result.status === 'IN_PROGRESS' ? 'The response is in progress, so the request can no longer be cancelled' : undefined}
                        style={{ width: '100%', marginTop: 14, padding: '9px 12px', borderRadius: 8, fontSize: 13 }}>
                        Cancel this request
                      </button>
                      {result.status === 'IN_PROGRESS' && (
                        <div role="note" className="no-print" style={{ marginTop: 8, fontSize: 12, color: 'var(--text-2)', background: 'var(--amber-soft)', border: '1px solid var(--border-amber)', borderRadius: 8, padding: '8px 10px', lineHeight: 1.45 }}>
                          The response team is already working on this request, so it can no longer be cancelled. Please call the volunteer using the Direct Call button.
                        </div>
                      )}
                    </>
                  )}
                  {!needsToken && result.id && (
                    <button type="button" className="btn-outline" onClick={() => navigateTo('request-details', { id: result.id })}
                      style={{ width: '100%', marginTop: 14, padding: '9px 12px', borderRadius: 8, fontSize: 13 }}>
                      View Full Request Details
                    </button>
                  )}
                </Panel>
                <TeamPanel status={result.status} volunteer={result.assigned_volunteer} />
                {!needsToken && result.id ? (
                  <Panel title="Communication Centre">
                    <CallButtons
                      emergencyId={result.id}
                      enabled={['ASSIGNED', 'IN_PROGRESS'].includes(result.status)}
                      onChat={() => setChatKey((k) => k + 1)}
                      back="guest-track"
                      backParams={{ trackingId: result.tracking_id }}
                    />
                    <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 10 }}>
                      {['ASSIGNED', 'IN_PROGRESS'].includes(result.status)
                        ? 'Reach the assigned volunteer and coordinator via voice call, chat, or video call.'
                        : ['RESOLVED', 'CANCELLED'].includes(result.status)
                          ? 'This request is closed. Chat history remains available in the chat window.'
                          : 'Voice call, chat, and video call unlock once a volunteer is assigned.'}
                    </div>
                  </Panel>
                ) : (
                  <Panel title="Communication Centre" badge={<Lock size={14} color="var(--text-3)" />}>
                    <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.55 }}>
                      Use Direct Call in the Assigned Response Team card to reach your volunteer by phone. In-app chat, voice, and video calls require an account.
                    </div>
                    <button type="button" className="btn-outline" onClick={() => navigateTo('login')}
                      style={{ marginTop: 12, padding: '8px 14px', borderRadius: 8, fontSize: 12.5 }}>
                      Log in for in-app chat &amp; calls
                    </button>
                  </Panel>
                )}
              </div>
            </div>
            {!needsToken && result.id && (
              <ChatPopup emergencyId={result.id} title="Chat with the response team" openKey={chatKey} />
            )}
          </>
        )}
      </div>

      {/* Yes / No before the guest's request is cancelled */}
      {askCancel && result && (
        <CancelRequestDialog ticket={result.tracking_id} onConfirm={cancelRequest} onClose={() => setAskCancel(false)} />
      )}
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </div>
  );
}
