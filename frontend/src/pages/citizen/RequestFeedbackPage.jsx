import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, Lock, Star, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import { PAGE_MAX, RequestStyles, Panel, STATUS_STYLE, chip, fmtDateTime } from '../../components/RequestParts';

// Words shown under the stars
const RATING_LABELS = ['', 'Poor', 'Fair', 'Good', 'Very Good', 'Excellent'];
const MAX_COMMENT = 500;

// Small Yes / No (/ Not sure) toggle used by the two questions
function Choice({ options, value, onChange }) {
  return (
    <div role="radiogroup" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button key={String(o.value)} type="button" role="radio" aria-checked={on} onClick={() => onChange(on ? null : o.value)}
            style={{
              padding: '8px 16px', borderRadius: 999, fontSize: 13, fontWeight: 700, cursor: 'pointer',
              background: on ? 'var(--teal-text)' : 'var(--surface)', color: on ? '#fff' : 'var(--text-2)',
              border: `1px solid ${on ? 'var(--teal-text)' : 'var(--border)'}`,
            }}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

// "Share Your Feedback" page for a RESOLVED request (opened from the Request Details page).
// The rating is compulsory; the two questions and the comment are optional.
export default function RequestFeedbackPage({ id }) {
  const { navigateTo } = useAuth();
  const [data, setData] = useState(null);          // the request
  const [error, setError] = useState('');          // load error
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [helpful, setHelpful] = useState(null);    // true / false / null (not answered)
  const [courteous, setCourteous] = useState(null);// 'YES' / 'NO' / 'NOT_SURE' / null
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [done, setDone] = useState(false);         // success pop-up

  useEffect(() => {
    if (!id) return;
    api.getCitizenEmergencyDetail(id).then(setData).catch((e) => setError(e.message || 'Could not load this request.'));
  }, [id]);

  const shown = hover || rating;
  const backToRequest = () => navigateTo('request-details', { id });

  const submit = async (e) => {
    e.preventDefault();
    if (!rating) { setSubmitError('Please choose a star rating first.'); return; }
    if (busy) return;
    setBusy(true); setSubmitError('');
    try {
      await api.sendFeedback(id, { rating, response_helpful: helpful, responders_courteous: courteous || '', comment: comment.trim() });
      setDone(true);
    } catch (err) {
      setSubmitError(err.message || 'Could not send your feedback. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const team = data?.assigned_volunteer?.name;
  const closedWithoutFeedback = data && data.status === 'RESOLVED' && !data.feedback;

  return (
    <div className="rq-green" style={{ background: 'var(--bg)', minHeight: '70vh', padding: '28px 20px 60px' }}>
      <RequestStyles />
      <div style={{ maxWidth: 780, margin: '0 auto' }}>
        <button type="button" onClick={backToRequest} style={{ background: 'none', border: 'none', color: 'var(--teal-text)', fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, padding: 0, marginBottom: 14 }}>
          <ArrowLeft size={15} /> Back to request details
        </button>

        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-3)', marginBottom: 8 }}>
          Citizen Portal &rsaquo; My Requests &rsaquo; <span style={{ color: 'var(--teal-text)', fontWeight: 700 }}>Share Feedback</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
          <h1 style={{ fontSize: 28, fontWeight: 800, color: 'var(--text)', margin: 0 }}>Share Your Feedback</h1>
          <span style={chip(STATUS_STYLE.RESOLVED)}>Resolved request</span>
        </div>
        <p style={{ color: 'var(--text-2)', fontSize: 14, margin: '0 0 20px' }}>Your feedback helps us recognise volunteers and improve emergency response in your area.</p>

        {error && <Panel><div role="alert" style={{ color: 'var(--red-text)', fontWeight: 700 }}>{error}</div></Panel>}
        {!data && !error && <Panel><div style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--text-2)' }}><Loader2 size={16} className="spin" /> Loading…</div></Panel>}

        {data && (
          <>
            {/* Which request this feedback is for */}
            <Panel style={{ marginBottom: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                <div>
                  <div className="font-mono" style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--teal-text)' }}>{data.tracking_id}</div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)', marginTop: 2 }}>{data.title}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-3)', marginTop: 2 }}>Last updated {fmtDateTime(data.updated_at)}</div>
                </div>
                {team && <div style={{ fontSize: 12.5, color: 'var(--text-2)', textAlign: 'right' }}>Assigned responder<br /><b style={{ color: 'var(--text)' }}>{team}</b></div>}
              </div>
            </Panel>

            {!closedWithoutFeedback ? (
              <Panel>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>
                  {data.feedback ? 'You have already shared your feedback for this request. Thank you!' : 'Feedback opens once the request is resolved.'}
                </div>
                <button type="button" className="btn-primary" onClick={backToRequest} style={{ marginTop: 14, padding: '10px 18px', borderRadius: 8 }}>Back to request</button>
              </Panel>
            ) : (
              <form onSubmit={submit}>
                <Panel title="Overall experience" style={{ marginBottom: 18 }}>
                  <div style={{ textAlign: 'center', padding: '6px 0 4px' }}>
                    <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)', marginBottom: 10 }}>How was your overall experience? <span style={{ color: 'var(--red-text)' }}>*</span></div>
                    <div role="radiogroup" aria-label="Rating" style={{ display: 'inline-flex', gap: 6 }}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`}
                          onClick={() => setRating(n)} onMouseEnter={() => setHover(n)} onMouseLeave={() => setHover(0)}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2 }}>
                          <Star size={38} fill={n <= shown ? '#f59e0b' : 'none'} color={n <= shown ? '#f59e0b' : 'var(--text-3)'} />
                        </button>
                      ))}
                    </div>
                    <div style={{ marginTop: 6, fontSize: 13.5, fontWeight: 700, color: 'var(--teal-text)', minHeight: 20 }}>{RATING_LABELS[shown]}</div>
                  </div>
                </Panel>

                <Panel title="A few quick questions" style={{ marginBottom: 18 }}>
                  <div style={{ display: 'grid', gap: 18 }}>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}><ThumbsUp size={14} /> Was the response fast and helpful?</div>
                      <div style={{ fontSize: 12, color: 'var(--text-3)', marginBottom: 8 }}>Did the team reach you on time and help effectively?</div>
                      <Choice value={helpful} onChange={setHelpful} options={[{ value: true, label: 'Yes' }, { value: false, label: 'No' }]} />
                    </div>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}><ThumbsDown size={14} style={{ transform: 'scaleY(-1)' }} /> Were the responders courteous?</div>
                      <div style={{ fontSize: 12, color: 'var(--text-3)', marginBottom: 8 }}>Did the volunteers treat you with respect and care?</div>
                      <Choice value={courteous} onChange={setCourteous} options={[{ value: 'YES', label: 'Yes' }, { value: 'NO', label: 'No' }, { value: 'NOT_SURE', label: 'Not sure' }]} />
                    </div>
                  </div>
                </Panel>

                <Panel title="Tell us about your experience (optional)" style={{ marginBottom: 18 }}>
                  <textarea className="input-field" rows={5} maxLength={MAX_COMMENT} value={comment} onChange={(e) => setComment(e.target.value)}
                    placeholder="Write your comments here, for example how fast the team arrived or how they supported you." aria-label="Comments"
                    style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical' }} />
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: 6, fontSize: 12, color: 'var(--text-3)' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><Lock size={12} /> Your review is kept private and will not be shown publicly.</span>
                    <span>{comment.length}/{MAX_COMMENT}</span>
                  </div>
                </Panel>

                {submitError && <div role="alert" style={{ marginBottom: 12, color: 'var(--red-text)', fontWeight: 700, fontSize: 13.5 }}>{submitError}</div>}
                <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                  <button type="button" className="btn-outline" onClick={backToRequest} disabled={busy} style={{ padding: '11px 20px', borderRadius: 8 }}>Skip for now</button>
                  <button type="submit" className="btn-primary" disabled={busy}
                    style={{ padding: '11px 22px', borderRadius: 8, display: 'inline-flex', alignItems: 'center', gap: 6, opacity: rating ? 1 : 0.65 }}>
                    {busy && <Loader2 size={15} className="spin" />} Submit feedback
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </div>

      {/* Thank-you pop-up after the feedback is saved */}
      {done && data && (
        <div className="modal-overlay" role="presentation">
          <div className="modal" role="dialog" aria-modal="true" aria-label="Feedback received" style={{ maxWidth: 440, textAlign: 'center' }}>
            <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--teal-soft)', color: 'var(--teal-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px', border: '2px solid var(--border-teal)' }}>
              <CheckCircle2 size={34} />
            </div>
            <span style={{ ...chip(STATUS_STYLE.RESOLVED), display: 'inline-block' }}>Feedback received</span>
            <h2 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text)', margin: '10px 0 6px' }}>Thank you for your feedback!</h2>
            <p style={{ fontSize: 13.5, color: 'var(--text-2)', margin: '0 0 16px', lineHeight: 1.55 }}>Your rating and comments have been recorded. They help us recognise volunteers and improve emergency response in your community.</p>
            <div style={{ textAlign: 'left', background: 'var(--teal-soft)', border: '1px solid var(--border-teal)', borderRadius: 10, padding: '12px 14px', fontSize: 13, display: 'grid', gap: 6, marginBottom: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-3)' }}>Request ID</span><b className="font-mono">{data.tracking_id}</b></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-3)' }}>Rating given</span><b>{rating} {rating === 1 ? 'star' : 'stars'}</b></div>
              {team && <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-3)' }}>Responder</span><b>{team}</b></div>}
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button type="button" className="btn-primary" onClick={() => navigateTo('my-requests')} style={{ flex: '1 1 160px', padding: '11px 14px', borderRadius: 8 }}>Go to My Requests</button>
              <button type="button" className="btn-outline" onClick={() => navigateTo('dashboard')} style={{ flex: '1 1 160px', padding: '11px 14px', borderRadius: 8 }}>Back to Dashboard</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
