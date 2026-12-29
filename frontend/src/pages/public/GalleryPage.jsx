import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, X, Trash2 } from 'lucide-react';
import { api, API_BASE } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { PAGE_MAX, fmtDateTime } from '../../components/RequestParts.jsx';
import { EmptyState, ErrorBlock, LoadingBlock, Pager } from '../../components/admin/AdminParts.jsx';

const imgSrc = (url) => (url && /^https?:\/\//i.test(url) ? url : `${API_BASE}${url}`);

// "Our Works" — public gallery showing ONLY work photos posted by volunteers.
// Citizen and guest photos are never shown here (they are visible only to volunteers and admins).
// Nobody can upload from this page; Admins alone can remove photos from this gallery.
export default function GalleryPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(null);            // the gallery row currently shown full-size, or null
  const [confirmRemove, setConfirmRemove] = useState(null); // gallery row pending admin confirmation
  const [removing, setRemoving] = useState(false);

  const load = useCallback(() => {
    setError('');
    api.getPublicGallery({ page }).then(setData).catch((e) => setError(e.message || 'Could not load the gallery.'));
  }, [page]);

  useEffect(() => { load(); }, [load]);

  const doRemove = async (row) => {
    setRemoving(true);
    try {
      await api.adminRemoveGalleryPhoto(row.id);
      setOpen((cur) => (cur?.id === row.id ? null : cur));
      load();
    } catch (e) {
      setError(e.message || 'Could not remove that photo.');
    } finally {
      setRemoving(false);
      setConfirmRemove(null);
    }
  };

  return (
    <div className="animate-fade-in" style={{ background: 'var(--bg)', minHeight: '70vh', padding: '36px 20px 60px' }}>
      <div style={{ maxWidth: PAGE_MAX, margin: '0 auto' }}>
        <div style={{ textAlign: 'center', marginBottom: 30 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'var(--royal-soft)', color: 'var(--royal-text)', border: '1px solid var(--border-primary)', borderRadius: 999, padding: '6px 14px', fontSize: 12.5, fontWeight: 700, marginBottom: 14 }}>
            <Camera size={14} /> Our Works
          </div>
          <h1 style={{ fontSize: 30, fontWeight: 800, color: 'var(--text)', margin: 0 }}>Moments from the Field</h1>
          <p style={{ color: 'var(--text-2)', fontSize: 14, maxWidth: 560, margin: '8px auto 0' }}>
            Work photos shared by our verified volunteers from real emergency response efforts.
          </p>
        </div>

        {error && <ErrorBlock message={error} onRetry={load} />}
        {!error && !data && <LoadingBlock />}

        {data && data.results.length === 0 && (
          <EmptyState icon={Camera} text="No volunteer work photos have been shared yet." />
        )}

        {data && data.results.length > 0 && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 16 }}>
              {data.results.map((row) => (
                <div key={row.id} style={{ position: 'relative', border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden', background: 'var(--surface)', boxShadow: 'var(--shadow-sm)' }}>
                  <button type="button" onClick={() => setOpen(row)}
                    style={{ width: '100%', padding: 0, border: 'none', background: 'transparent', cursor: 'zoom-in', textAlign: 'left', display: 'block' }}>
                    <div style={{ aspectRatio: '4 / 3', background: 'var(--surface-2)', overflow: 'hidden' }}>
                      <img src={imgSrc(row.url)} alt={row.emergency_type_display} loading="lazy"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                    </div>
                    <div style={{ padding: '10px 12px' }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>{row.emergency_type_display}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 2 }}>{fmtDateTime(row.uploaded_at)}</div>
                    </div>
                  </button>
                  {isAdmin && (
                    <button type="button" title="Remove from Our Works" aria-label="Remove from Our Works"
                      onClick={() => setConfirmRemove(row)}
                      style={{ position: 'absolute', top: 8, right: 8, display: 'flex', alignItems: 'center', gap: 4, padding: '5px 8px', borderRadius: 8, border: 'none', background: 'rgba(15,23,42,0.75)', color: '#fff', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>
                      <Trash2 size={12} /> Remove
                    </button>
                  )}
                </div>
              ))}
            </div>

            {data.pages > 1 && (
              <div style={{ display: 'flex', justifyContent: 'center', marginTop: 28 }}>
                <Pager page={data.page} pages={data.pages} onPage={setPage} />
              </div>
            )}
          </>
        )}
      </div>

      {open && createPortal(
        <div role="dialog" aria-label="Photo, full size" onClick={() => setOpen(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: '24px 16px', boxSizing: 'border-box', gap: 12 }}>
          <img src={imgSrc(open.url)} alt={open.emergency_type_display} onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '88vw', maxHeight: '78vh', objectFit: 'contain', borderRadius: 10, boxShadow: '0 10px 40px rgba(0,0,0,0.5)' }} />
          <div style={{ color: '#fff', fontSize: 13, textAlign: 'center' }}>{open.emergency_type_display} · {fmtDateTime(open.uploaded_at)}</div>
          <button type="button" onClick={() => setOpen(null)} aria-label="Close"
            style={{ position: 'fixed', top: 18, right: 18, background: 'rgba(255,255,255,.18)', border: 'none', color: '#fff', borderRadius: '50%', width: 38, height: 38, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', zIndex: 2001 }}>
            <X size={18} />
          </button>
        </div>,
        document.body,
      )}

      {confirmRemove && createPortal(
        <div className="modal-overlay" role="presentation" style={{ zIndex: 2000 }} onMouseDown={(e) => { if (e.target === e.currentTarget && !removing) setConfirmRemove(null); }}>
          <div className="modal" role="dialog" aria-modal="true" style={{ maxWidth: 420 }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 800, color: 'var(--text)' }}>Remove photo from Our Works?</h3>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--text-2)' }}>
              This photo will be hidden from the public Our Works gallery. It will remain accessible inside the emergency request for admins and volunteers.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn-outline" onClick={() => setConfirmRemove(null)} disabled={removing}>Keep</button>
              <button type="button" className="btn-danger" onClick={() => doRemove(confirmRemove)} disabled={removing}>
                {removing ? 'Removing…' : 'Yes, remove'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
