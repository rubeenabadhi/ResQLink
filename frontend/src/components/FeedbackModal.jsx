import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Star, Loader2 } from 'lucide-react';
import { api } from '../api/client';

const LABELS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

// Pop-up where the reporter rates the response after the request is resolved.
//   emergencyId : the request
//   onClose     : close without sending
//   onDone      : called after the feedback is saved (the page then shows a success message)
export default function FeedbackModal({ emergencyId, onClose, onDone }) {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const shown = hover || rating;

  const submit = async (e) => {
    e.preventDefault();
    if (!rating || busy) return;
    setBusy(true); setError('');
    try {
      await api.sendFeedback(emergencyId, { rating, comment: comment.trim() });
      onDone();
    } catch (err) {
      setError(err.message || 'Could not send your feedback.');
      setBusy(false);
    }
  };

  return createPortal(
    <div className="modal-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <form className="modal" role="dialog" aria-modal="true" aria-labelledby="fb-title" onSubmit={submit} style={{ maxWidth: 440 }}>
        <h2 id="fb-title" style={{ margin: 0, fontSize: 19, fontWeight: 800, color: 'var(--text)' }}>How was the response?</h2>
        <p style={{ margin: '6px 0 14px', fontSize: 13.5, color: 'var(--text-2)' }}>Your feedback helps the coordinators and volunteers improve.</p>

        <div role="radiogroup" aria-label="Rating" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`}
              onClick={() => setRating(n)} onMouseEnter={() => setHover(n)} onMouseLeave={() => setHover(0)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2 }}>
              <Star size={32} fill={n <= shown ? '#f59e0b' : 'none'} color={n <= shown ? '#f59e0b' : 'var(--text-3)'} />
            </button>
          ))}
          <span style={{ marginLeft: 8, fontSize: 13, fontWeight: 700, color: 'var(--text-2)' }}>{LABELS[shown]}</span>
        </div>

        <textarea className="input-field" rows={4} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)}
          placeholder="Tell us more (optional)" aria-label="Comment" style={{ width: '100%', marginTop: 14, resize: 'vertical', boxSizing: 'border-box' }} />

        {error && <div role="alert" style={{ marginTop: 10, fontSize: 13, color: 'var(--red-text)', fontWeight: 700 }}>{error}</div>}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn-outline" onClick={onClose} disabled={busy} style={{ padding: '9px 18px', borderRadius: 8 }}>Not now</button>
          <button type="submit" className="btn-primary" disabled={!rating || busy} style={{ padding: '9px 18px', borderRadius: 8, display: 'inline-flex', alignItems: 'center', gap: 6, opacity: !rating || busy ? 0.6 : 1 }}>
            {busy && <Loader2 size={14} className="spin" />} Send feedback
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
