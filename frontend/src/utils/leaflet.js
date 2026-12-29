// Loads the free Leaflet map library (open source) from a CDN only when a map is needed.
// No npm package, so the Docker node_modules volume does not have to be touched.
const LEAFLET_VERSION = '1.9.4';
const BASE = `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist`;

let loading = null; // one shared promise so the script is added only once

export function loadLeaflet() {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.L) return Promise.resolve(window.L);
  if (loading) return loading;

  loading = new Promise((resolve, reject) => {
    // Stylesheet
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = `${BASE}/leaflet.css`;
    document.head.appendChild(css);
    // Script
    const js = document.createElement('script');
    js.src = `${BASE}/leaflet.js`;
    js.async = true;
    js.onload = () => resolve(window.L);
    js.onerror = () => { loading = null; reject(new Error('Map library could not be loaded')); };
    document.head.appendChild(js);
  });
  return loading;
}

// Red map pin drawn with inline SVG (avoids Leaflet's default image files)
export function pinIcon(L, color = '#DC2626') {
  return L.divIcon({
    className: 'resq-pin',
    html: `<svg width="34" height="44" viewBox="0 0 34 44" xmlns="http://www.w3.org/2000/svg">
      <path d="M17 43C17 43 31 27.5 31 16.5C31 8.5 24.7 2 17 2C9.3 2 3 8.5 3 16.5C3 27.5 17 43 17 43Z" fill="${color}" stroke="#fff" stroke-width="2.5"/>
      <circle cx="17" cy="16.5" r="5.5" fill="#fff"/></svg>`,
    iconSize: [34, 44],
    iconAnchor: [17, 43],
  });
}

// OpenStreetMap Standard tiles: best local detail (small roads, buildings, landmarks in Kerala/India),
// completely free and requires no API key. Attribution is required by the OSM licence.
export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
export const TILE_OPTIONS = { maxZoom: 19 };