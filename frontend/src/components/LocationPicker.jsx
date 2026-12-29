import React, { useEffect, useRef, useState } from 'react';
import { MapPin, Search, Crosshair, Loader2, X } from 'lucide-react';
import { loadLeaflet, pinIcon, TILE_URL, TILE_ATTRIBUTION, TILE_OPTIONS } from '../utils/leaflet';

// Free services used here (no API key, no card):
//  - Photon (photon.komoot.io): place search while typing (built for search-as-you-type)
//  - Nominatim (nominatim.openstreetmap.org): address for a pin, ONLY after a user action (policy forbids autocomplete)
//  - Leaflet + OpenStreetMap tiles: the map
const PHOTON = 'https://photon.komoot.io/api/';
const NOMINATIM_REVERSE = 'https://nominatim.openstreetmap.org/reverse';

// Turns one Photon result into a readable one-line address
function labelFromPhoton(p = {}) {
  const parts = [p.name, p.street && `${p.housenumber ? p.housenumber + ' ' : ''}${p.street}`, p.district, p.city || p.county, p.state, p.postcode, p.country];
  const seen = new Set();
  return parts.filter((x) => x && !seen.has(x) && seen.add(x)).join(', ');
}

// value = { address, lat, lng }  |  onChange receives the same shape
export default function LocationPicker({ value, onChange }) {
  const { address = '', lat = null, lng = null } = value || {};

  const [results, setResults] = useState([]);     // search suggestions
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [note, setNote] = useState('');
  const [mapError, setMapError] = useState('');

  const mapDiv = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const boxRef = useRef(null);
  const typedRef = useRef(false);                  // true only when the user typed (not when we set the text)
  const latest = useRef({ onChange });
  latest.current.onChange = onChange;

  // ── Address for a pin (called only after the user drops/moves the pin or taps GPS) ──
  const reverse = async (la, ln) => {
    try {
      const res = await fetch(`${NOMINATIM_REVERSE}?format=jsonv2&lat=${la}&lon=${ln}`, { headers: { Accept: 'application/json' } });
      const data = await res.json();
      return data.display_name || `${la.toFixed(5)}, ${ln.toFixed(5)}`;
    } catch {
      return `${la.toFixed(5)}, ${ln.toFixed(5)}`;   // offline: keep the coordinates as the address
    }
  };

  const setPoint = async (la, ln, text) => {
    setNote('Looking up the address...');
    const addr = text || await reverse(la, ln);
    typedRef.current = false;
    latest.current.onChange({ address: addr, lat: la, lng: ln });
    setNote('Location pinned. Drag the pin to fine-tune it.');
  };

  // ── Build the map once ──
  useEffect(() => {
    let cancelled = false;
    loadLeaflet().then((L) => {
      if (cancelled || !mapDiv.current || mapRef.current) return;
      const map = L.map(mapDiv.current, { zoomControl: true, scrollWheelZoom: false }).setView([22.5, 79], 4);
      L.tileLayer(TILE_URL, { ...TILE_OPTIONS, attribution: TILE_ATTRIBUTION }).addTo(map);
      // Tap/click anywhere on the map to pin that spot
      map.on('click', (e) => setPoint(e.latlng.lat, e.latlng.lng));
      mapRef.current = map;
      setTimeout(() => map.invalidateSize(), 100);
    }).catch(() => setMapError('The map could not be loaded. You can still type the address.'));
    return () => { cancelled = true; if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; markerRef.current = null; } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Keep the pin in step with lat/lng ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map || window.L === null || window.L === undefined) return;
    const L = window.L;
    if (lat === null || lng === null) {
      if (markerRef.current) { markerRef.current.remove(); markerRef.current = null; }
      return;
    }
    if (!markerRef.current) {
      markerRef.current = L.marker([lat, lng], { draggable: true, icon: pinIcon(L) }).addTo(map);
      markerRef.current.on('dragend', () => { const p = markerRef.current.getLatLng(); setPoint(p.lat, p.lng); });
    } else {
      markerRef.current.setLatLng([lat, lng]);
    }
    map.setView([lat, lng], Math.max(map.getZoom(), 15), { animate: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat, lng, mapRef.current]);

  // ── Search while typing (waits 500 ms after the last key, needs 3+ letters) ──
  useEffect(() => {
    if (!typedRef.current) return undefined;
    const q = address.trim();
    if (q.length < 3) { setResults([]); return undefined; }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`${PHOTON}?q=${encodeURIComponent(q)}&limit=5&lang=en`, { signal: ctrl.signal });
        const data = await res.json();
        setResults((data.features || []).map((f) => ({
          label: labelFromPhoton(f.properties),
          lat: f.geometry.coordinates[1],
          lng: f.geometry.coordinates[0],
        })).filter((r) => r.label));
        setOpen(true);
      } catch (e) {
        if (e.name !== 'AbortError') setResults([]);
      } finally {
        setSearching(false);
      }
    }, 500);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [address]);

  // Close the suggestion list when clicking elsewhere
  useEffect(() => {
    const close = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const onType = (e) => {
    typedRef.current = true;
    // Typing again means the old pin no longer matches the text
    onChange({ address: e.target.value, lat: null, lng: null });
    setNote('');
  };

  const choose = (r) => {
    setOpen(false);
    setResults([]);
    typedRef.current = false;
    onChange({ address: r.label, lat: r.lat, lng: r.lng });
    setNote('Location pinned. Drag the pin to fine-tune it.');
  };

  const useGps = () => {
    if (!navigator.geolocation) { setNote('Your browser does not support GPS. Search or tap the map instead.'); return; }
    setLocating(true);
    setNote('Getting your GPS location...');
    navigator.geolocation.getCurrentPosition(
      async (pos) => { await setPoint(pos.coords.latitude, pos.coords.longitude); setLocating(false); },
      () => { setLocating(false); setNote('GPS is blocked or unavailable. Search for a place or tap the map instead.'); },
      { enableHighAccuracy: true, timeout: 12000 }
    );
  };

  const clear = () => { typedRef.current = false; setResults([]); onChange({ address: '', lat: null, lng: null }); setNote(''); };

  return (
    <div>
      {/* Search box + GPS button */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <div ref={boxRef} style={{ position: 'relative', flex: '1 1 260px' }}>
          <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }} />
          <input
            className="input-field"
            value={address}
            onChange={onType}
            onFocus={() => results.length && setOpen(true)}
            placeholder="Search any place, street, landmark or city..."
            style={{ paddingLeft: 36, paddingRight: 36 }}
            aria-label="Emergency location"
            autoComplete="off"
          />
          {searching && <Loader2 className="spin" size={15} style={{ position: 'absolute', right: 12, top: '50%', marginTop: -7.5, color: 'var(--text-3)' }} />}
          {!searching && address && (
            <button type="button" onClick={clear} aria-label="Clear location" style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-3)', padding: 4 }}>
              <X size={15} />
            </button>
          )}

          {/* Suggestions */}
          {open && results.length > 0 && (
            <ul role="listbox" style={{ position: 'absolute', zIndex: 1000, left: 0, right: 0, top: 'calc(100% + 4px)', margin: 0, padding: 4, listStyle: 'none', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, boxShadow: 'var(--shadow-lg)', maxHeight: 260, overflowY: 'auto' }}>
              {results.map((r, i) => (
                <li key={`${r.lat}-${r.lng}-${i}`} role="option">
                  <button type="button" onClick={() => choose(r)} style={{ width: '100%', textAlign: 'left', background: 'none', border: 'none', cursor: 'pointer', padding: '9px 10px', borderRadius: 8, display: 'flex', gap: 8, alignItems: 'flex-start', color: 'var(--text)', fontSize: 13 }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--surface-3)'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = 'none'; }}>
                    <MapPin size={15} style={{ marginTop: 2, flexShrink: 0, color: 'var(--red-text)' }} />
                    <span>{r.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <button type="button" className="btn-teal" onClick={useGps} disabled={locating} style={{ padding: '10px 16px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
          {locating ? <Loader2 className="spin" size={15} /> : <Crosshair size={15} />} Use my GPS
        </button>
      </div>

      {/* Map */}
      <div style={{ marginTop: 10, borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border)', position: 'relative', isolation: 'isolate', zIndex: 1 }}>
        <div ref={mapDiv} style={{ height: 260, background: 'var(--surface-3)' }} data-testid="location-map" />
        {mapError && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, textAlign: 'center', fontSize: 13, color: 'var(--text-2)' }}>{mapError}</div>}
      </div>

      <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 6, minHeight: 16 }}>
        {note || 'Search a place, tap the map, or use GPS. You can report for any location, not only where you are.'}
      </div>
    </div>
  );
}