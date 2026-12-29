import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Eye, EyeOff, Trash2, ExternalLink, X } from 'lucide-react';
import { api, API_BASE } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import AdminLayout from '../../components/admin/AdminLayout.jsx';
import { AdminStat, EmptyState, ErrorBlock, LoadingBlock, Segmented, Toast, PaginationBar, num } from '../../components/admin/AdminParts.jsx';
import { fmtDateTime } from '../../components/RequestParts.jsx';

const imgSrc = (url) => (url && /^https?:\/\//i.test(url) ? url : `${API_BASE}${url}`);

const FILTERS = [
  { value: 'all', label: 'All Photos' },
  { value: 'public', label: 'Visible' },
  { value: 'hidden', label: 'Hidden' },
];

// Admin management page for "Our Works": lists ONLY volunteer-uploaded photos and lets the
// Admin decide which ones stay visible on the public Our Works page, hide them, or delete them.
export default function AdminOurWorksPage() {
  const { navigateTo } = useAuth();
  const [visibility, setVisibility] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [toast, setToast] = useState(null);
  const [preview, setPreview] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => { setPage(1); }, [visibility, pageSize]);

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    api.adminGallery({ visibility, page, page_size: pageSize })
      .then(setData)
      .catch((e) => setError(e.message || 'Could not load volunteer photos.'))
      .finally(() => setLoading(false));
  }, [visibility, page, pageSize]);

  useEffect(() => { load(); }, [load]);

  const toggleVisibility = async (row) => {
    const next = !row.is_public;
    setBusyId(row.id);
    try {
      await api.adminSetGalleryVisibility(row.id, next);
      setToast({
        title: next ? 'Published to Our Works' : 'Hidden from Our Works',
        message: next
          ? 'This volunteer photo is now visible on the public Our Works page.'
          : 'This photo is now hidden from the public Our Works page.',
        tone: 'success',
      });
      load();
    } catch (e) {
      setToast({ title: 'Update Failed', message: e.message || 'Could not update photo visibility.', tone: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      await api.adminDeleteGalleryPhoto(deleteTarget.id);
      setToast({ title: 'Photo Deleted', message: 'The photo has been permanently deleted.', tone: 'success' });
      if (preview?.id === deleteTarget.id) setPreview(null);
      setDeleteTarget(null);
      load();
    } catch (e) {
      setToast({ title: 'Delete Failed', message: e.message || 'Could not delete this photo.', tone: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AdminLayout
      active="admin-our-works"
      title="Our Works"
      subtitle="Manage volunteer-uploaded photos shown on the public Our Works gallery. Citizen and guest photos never appear here."
      actions={(
        <button type="button" className="btn-outline" onClick={() => navigateTo('gallery')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', fontSize: 13 }}>
          <ExternalLink size={15} /> View Public Page
        </button>
      )}
    >
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}

      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', marginBottom: 18 }}>
        <AdminStat tone="blue" icon={<Camera size={17} />} label="Total Volunteer Photos" value={data ? num(data.total_count) : '…'}
          hint="All photos uploaded by volunteers" onClick={() => setVisibility('all')} />
        <AdminStat tone="green" icon={<Eye size={17} />} label="Visible in Our Works" value={data ? num(data.public_count) : '…'}
          hint="Shown to all visitors" onClick={() => setVisibility('public')} />
        <AdminStat tone="orange" icon={<EyeOff size={17} />} label="Hidden" value={data ? num(data.hidden_count) : '…'}
          hint="Visible only to admins & volunteers" onClick={() => setVisibility('hidden')} />
      </div>

      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, boxShadow: 'var(--shadow-sm)' }}>
        <div style={{ padding: 16, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', borderBottom: '1px solid var(--border)' }}>
          <Segmented label="Visibility" value={visibility} onChange={setVisibility} options={FILTERS} />
        </div>

        <div style={{ padding: 16 }}>
          {error && <ErrorBlock message={error} onRetry={load} />}
          {!error && loading && !data && <LoadingBlock />}
          {!error && data && data.results.length === 0 && (
            <EmptyState icon={Camera} text="No volunteer photos match this filter." />
          )}

          {!error && data && data.results.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 16, opacity: loading ? 0.65 : 1, transition: 'opacity .15s' }}>
              {data.results.map((row) => (
                <div key={row.id} style={{ border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden', background: 'var(--surface-2)', display: 'flex', flexDirection: 'column' }}>
                  <button type="button" onClick={() => setPreview(row)}
                    style={{ position: 'relative', width: '100%', padding: 0, border: 'none', background: 'var(--surface-3)', aspectRatio: '4 / 3', cursor: 'zoom-in', overflow: 'hidden', display: 'block' }}>
                    <img src={imgSrc(row.url)} alt={row.emergency_type_display} loading="lazy"
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                    <span style={{
                      position: 'absolute', top: 8, left: 8, fontSize: 10.5, fontWeight: 800, padding: '3px 8px', borderRadius: 999,
                      background: row.is_public ? 'rgba(22,163,74,0.92)' : 'rgba(15,23,42,0.82)', color: '#fff',
                      display: 'inline-flex', alignItems: 'center', gap: 4,
                    }}>
                      {row.is_public ? <><Eye size={11} /> Visible</> : <><EyeOff size={11} /> Hidden</>}
                    </span>
                  </button>

                  <div style={{ padding: 12, display: 'grid', gap: 4, flex: 1 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{row.emergency_type_display}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-2)' }}>By {row.volunteer_name}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-3)' }}>{fmtDateTime(row.uploaded_at)}</div>
                    <button type="button" onClick={() => navigateTo('admin-emergency-offers', { id: row.emergency_id, from: 'admin-our-works' })}
                      className="font-mono"
                      style={{ justifySelf: 'start', background: 'none', border: 'none', padding: 0, fontSize: 11.5, fontWeight: 700, color: 'var(--royal-text)', cursor: 'pointer', marginTop: 2 }}>
                      {row.tracking_id}
                    </button>
                  </div>

                  <div style={{ padding: '10px 12px', borderTop: '1px solid var(--border)', display: 'flex', gap: 8 }}>
                    <button type="button" className="btn-outline" disabled={busyId === row.id} onClick={() => toggleVisibility(row)}
                      style={{ flex: 1, padding: '7px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
                      {row.is_public ? <><EyeOff size={13} /> Hide</> : <><Eye size={13} /> Show</>}
                    </button>
                    <button type="button" className="btn-danger" disabled={busyId === row.id} onClick={() => setDeleteTarget(row)}
                      style={{ padding: '7px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
                      <Trash2 size={13} /> Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        {data && !error && (
          <PaginationBar
            page={data.page || page}
            pages={data.pages || 1}
            count={data.count || 0}
            pageSize={pageSize}
            sizes={[12, 24, 48]}
            onPage={setPage}
            onPageSize={setPageSize}
            label="photos"
          />
        )}
      </div>

      {preview && createPortal(
        <div role="dialog" aria-label="Photo, full size" onClick={() => setPreview(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: '24px 16px', boxSizing: 'border-box', gap: 10 }}>
          <img src={imgSrc(preview.url)} alt={preview.emergency_type_display} onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '88vw', maxHeight: '78vh', objectFit: 'contain', borderRadius: 10, boxShadow: '0 10px 40px rgba(0,0,0,0.5)' }} />
          <div style={{ color: '#fff', fontSize: 13, textAlign: 'center' }}>
            {preview.emergency_type_display} · {preview.volunteer_name} · {fmtDateTime(preview.uploaded_at)}
          </div>
          <button type="button" onClick={() => setPreview(null)} aria-label="Close"
            style={{ position: 'fixed', top: 18, right: 18, background: 'rgba(255,255,255,.18)', border: 'none', color: '#fff', borderRadius: '50%', width: 38, height: 38, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', zIndex: 2001 }}>
            <X size={18} />
          </button>
        </div>,
        document.body,
      )}

      {deleteTarget && createPortal(
        <div className="modal-overlay" role="presentation" style={{ zIndex: 2000 }} onMouseDown={(e) => { if (e.target === e.currentTarget && busyId !== deleteTarget.id) setDeleteTarget(null); }}>
          <div className="modal" role="dialog" aria-modal="true" style={{ maxWidth: 420 }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 800, color: 'var(--text)' }}>Delete this photo permanently?</h3>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--text-2)' }}>
              If you only want to remove it from the public gallery, click Cancel and use <strong>Hide</strong> instead. Deleting removes the image everywhere.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn-outline" onClick={() => setDeleteTarget(null)} disabled={busyId === deleteTarget.id}>Cancel</button>
              <button type="button" className="btn-danger" onClick={confirmDelete} disabled={busyId === deleteTarget.id}>
                {busyId === deleteTarget.id ? 'Deleting…' : 'Yes, delete'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </AdminLayout>
  );
}
