import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Radar, RefreshCw, AlertTriangle, Siren, HeartHandshake, PhoneCall, Clock, Search, MapPin, ChevronRight } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { withBack } from '../../utils/backTrail.js';
import AdminLayout from '../../components/admin/AdminLayout.jsx';
import { AdminCard, AdminStat, EmptyState, ErrorBlock, LoadingBlock, SeverityChip, StatusChip, num, timeAgo } from '../../components/admin/AdminParts.jsx';
import { loadLeaflet, pinIcon, TILE_URL, TILE_ATTRIBUTION, TILE_OPTIONS } from '../../utils/leaflet.js';

const REFRESH_MS = 8000;   // how often the live board refreshes itself (milliseconds)
const PIN_COLOR = { CRITICAL: '#dc2626', HIGH: '#ea580c', MEDIUM: '#d97706', LOW: '#0d9488' };

function LiveIncidentsMap({ incidents, onOpen }) {
  const mapDiv = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;
  const [mapErr, setMapErr] = useState('');

  useEffect(() => {
    let cancelled = false;
    loadLeaflet().then((L) => {
      if (cancelled || !mapDiv.current || mapRef.current) return;
      const map = L.map(mapDiv.current, { zoomControl: true, scrollWheelZoom: false }).setView([20.59, 78.96], 5);
      L.tileLayer(TILE_URL, { ...TILE_OPTIONS, attribution: TILE_ATTRIBUTION }).addTo(map);
      layerRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
      setTimeout(() => map.invalidateSize(), 100);
    }).catch(() => setMapErr('Map tiles could not be loaded right now.'));
    return () => {
      cancelled = true;
      if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; layerRef.current = null; }
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    const L = window.L;
    if (!map || !layer || !L) return;

    layer.clearLayers();
    const pinned = incidents.filter((i) => i.latitude !== null && i.longitude !== null);
    if (pinned.length === 0) return;

    const bounds = [];
    pinned.forEach((inc) => {
      const lat = Number(inc.latitude);
      const lng = Number(inc.longitude);
      if (Number.isNaN(lat) || Number.isNaN(lng)) return;
      bounds.push([lat, lng]);

      const box = document.createElement('div');
      box.style.minWidth = '190px';
      const code = document.createElement('div');
      code.style.fontWeight = '800';
      code.style.fontSize = '12px';
      code.textContent = `${inc.tracking_id} · ${inc.severity_display || inc.severity}`;
      const title = document.createElement('div');
      title.style.fontWeight = '700';
      title.style.margin = '4px 0';
      title.textContent = inc.title;
      const meta = document.createElement('div');
      meta.style.fontSize = '11.5px';
      meta.style.color = '#475569';
      meta.textContent = `${inc.status_display || inc.status}${inc.team?.length ? ` · ${inc.team.join(', ')}` : ''}`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'Open Request →';
      btn.style.marginTop = '8px';
      btn.style.padding = '5px 10px';
      btn.style.borderRadius = '6px';
      btn.style.border = 'none';
      btn.style.background = '#102C4E';
      btn.style.color = '#fff';
      btn.style.fontWeight = '700';
      btn.style.fontSize = '11.5px';
      btn.style.cursor = 'pointer';
      btn.onclick = () => onOpenRef.current(inc.id);
      box.append(code, title, meta, btn);

      L.marker([lat, lng], { icon: pinIcon(L, PIN_COLOR[inc.severity] || '#dc2626') })
        .bindPopup(box)
        .addTo(layer);
    });

    if (bounds.length === 1) map.setView(bounds[0], 13);
    else if (bounds.length > 1) map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
  }, [incidents]);

  return (
    <div style={{ position: 'relative', borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border)', isolation: 'isolate', zIndex: 1 }}>
      <div ref={mapDiv} style={{ height: 340, background: 'var(--surface-3)' }} />
      {mapErr && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-2)', fontSize: 13 }}>
          {mapErr}
        </div>
      )}
    </div>
  );
}

export default function AdminLiveMonitoringPage() {
  const { navigateTo } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const load = useCallback((silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setError('');
    api.adminLiveMonitoring()
      .then(setData)
      .catch((e) => { if (!silent) setError(e.message || 'Could not load live monitoring data.'); })
      .finally(() => { setLoading(false); setRefreshing(false); });
  }, []);

  useEffect(() => {
    load(false);
    const timer = setInterval(() => load(true), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  const filteredIncidents = useMemo(() => {
    const list = data?.incidents || [];
    const q = search.trim().toLowerCase().replace(/^#/, '');
    if (!q) return list;
    return list.filter((i) =>
      [i.tracking_id, i.title, i.address, i.landmark, ...(i.team || [])].some((v) => (v || '').toLowerCase().includes(q))
    );
  }, [data, search]);

  const s = data?.summary || {};

  return (
    <AdminLayout
      active="admin-monitoring"
      title="Live Monitoring"
      subtitle="Real-time view of active emergencies, field teams, and ongoing calls (auto-refreshes every 15s)."
      actions={(
        <button type="button" className="btn-outline" onClick={() => load(true)} disabled={refreshing}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', fontSize: 13 }}>
          <RefreshCw size={14} className={refreshing ? 'spin' : ''} /> {refreshing ? 'Refreshing…' : 'Refresh Now'}
        </button>
      )}
    >
      {error && <ErrorBlock message={error} onRetry={() => load(false)} />}
      {!error && !data && loading && <LoadingBlock text="Loading live operations…" />}

      {data && !error && (
        <div style={{ display: 'grid', gap: 18 }}>
          <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))' }}>
            <AdminStat tone="blue" icon={<Siren size={17} />} label="Active Emergencies" value={num(s.active_total)} hint={`${num(s.unassigned)} awaiting assignment`} />
            <AdminStat tone="red" icon={<AlertTriangle size={17} />} label="Critical Active" value={num(s.critical_active)} hint="Highest priority incidents" />
            <AdminStat tone="orange" icon={<Radar size={17} />} label="In Progress" value={num(s.in_progress)} hint="Teams currently deployed" />
            <AdminStat tone="green" icon={<HeartHandshake size={17} />} label="Available Volunteers" value={num(s.available_volunteers)} hint="Verified & ready for dispatch" />
            <AdminStat tone="blue" icon={<PhoneCall size={17} />} label="Active Calls" value={num(s.active_calls)} hint="Live voice/video call alerts" />
          </div>

          <AdminCard title="Live Incident Map" hint="Click any marker to inspect or manage the emergency request">
            <LiveIncidentsMap incidents={filteredIncidents} onOpen={(id) => navigateTo('admin-emergency-offers', withBack('admin-monitoring', {}, { id }))} />
          </AdminCard>

          <div className="adm-two">
            <AdminCard
              title={`Active Incidents (${filteredIncidents.length})`}
              hint="All open emergencies across reported, verified, assigned, and in-progress stages"
              action={(
                <div style={{ position: 'relative', width: 230 }}>
                  <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }} />
                  <input className="input-field font-mono" value={search} onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter by ID or place..." style={{ paddingLeft: 30, minHeight: 34, fontSize: 12.5 }} />
                </div>
              )}
            >
              {filteredIncidents.length === 0 ? (
                <EmptyState icon={Siren} text="No active incidents match your filter." />
              ) : (
                <div style={{ display: 'grid', gap: 10 }}>
                  {filteredIncidents.map((inc) => (
                    <div key={inc.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 14px', borderRadius: 12, background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 4 }}>
                          <span className="font-mono" style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--royal-text)' }}>{inc.tracking_id}</span>
                          <SeverityChip severity={inc.severity} />
                          <StatusChip status={inc.status} />
                        </div>
                        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{inc.title}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-2)', display: 'flex', alignItems: 'center', gap: 5, marginTop: 3 }}>
                          <MapPin size={12} /> {inc.landmark || inc.address}
                        </div>
                        {inc.team?.length > 0 && (
                          <div style={{ fontSize: 11.5, color: 'var(--teal-text)', fontWeight: 700, marginTop: 4 }}>
                            Team: {inc.team.join(', ')}
                          </div>
                        )}
                      </div>
                      <button type="button" className="btn-outline" onClick={() => navigateTo('admin-emergency-offers', withBack('admin-monitoring', {}, { id: inc.id }))}
                        style={{ padding: '7px 12px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        Open <ChevronRight size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </AdminCard>

            <AdminCard title="Live Activity Feed" hint="Latest status transitions across all emergencies">
              {data.recent_updates.length === 0 ? (
                <EmptyState icon={Clock} text="No status updates recorded yet." />
              ) : (
                <div style={{ display: 'grid', gap: 12 }}>
                  {data.recent_updates.map((u) => (
                    <div key={u.id} style={{ paddingBottom: 10, borderBottom: '1px solid var(--border)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                        <span className="font-mono" style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--royal-text)' }}>{u.tracking_id}</span>
                        <span style={{ fontSize: 11, color: 'var(--text-3)' }}>{timeAgo(u.created_at)}</span>
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--text)', marginTop: 4 }}>{u.notes || u.status}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 3 }}>By {u.updated_by_name}</div>
                    </div>
                  ))}
                </div>
              )}
            </AdminCard>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
