import { useEffect, useRef } from 'react';
import { getAuthToken } from '../api/client';

// Opens a live WebSocket connection to ONE emergency request's event feed, so a new chat
// message or status change reaches this tab the instant it happens, instead of waiting
// for the next poll. The backend only ever sends a small "something changed" signal
// (see backend/emergencies/signals.py for why) — this hook's job is just to call
// `onEvent({ kind, data })` so the caller can re-fetch over the normal REST API, which
// already knows who is allowed to see what.
//
// This is a progressive enhancement, not a replacement for polling: if the socket can't
// connect (dev server not running under Daphne yet, a firewall, Redis briefly down, the
// user not logged in), this hook simply never calls onEvent again, and the caller's own
// slower poll — which should always still run — is what keeps the page correct. We
// reconnect with backoff on an unexpected drop, but stop retrying once the server
// rejects us outright (4401 = bad/expired token, 4403 = not allowed to see this request).
const NO_RETRY_CODES = new Set([4401, 4403]);
const MAX_BACKOFF_MS = 30000;
const STABLE_MS = 15000;

function wsUrl(emergencyId) {
  const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api';
  const httpOrigin = apiBase.replace(/\/api\/?$/, '');
  const wsOrigin = httpOrigin.replace(/^http/, 'ws');
  const token = getAuthToken();
  return `${wsOrigin}/ws/emergencies/${emergencyId}/?token=${encodeURIComponent(token || '')}`;
}

export default function useEmergencySocket(emergencyId, onEvent, enabled = true) {
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;

  useEffect(() => {
    if (!enabled || !emergencyId || !getAuthToken()) return undefined;

    let socket = null;
    let retryTimer = null;
    let openedAt = 0;
    let backoff = 1000;
    let stopped = false;

    const connect = () => {
      if (stopped) return;
      socket = new WebSocket(wsUrl(emergencyId));

      socket.onopen = () => { openedAt = Date.now(); };

      socket.onmessage = (ev) => {
        try { handlerRef.current(JSON.parse(ev.data)); } catch { /* malformed frame: ignore it */ }
      };

      socket.onclose = (ev) => {
        if (stopped || NO_RETRY_CODES.has(ev.code)) return;
        // Only reset backoff if the connection stayed healthy; prevents rapid reconnect storms.
        if (openedAt && Date.now() - openedAt >= STABLE_MS) backoff = 1000;
        openedAt = 0;
        retryTimer = setTimeout(connect, backoff);
        backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
      };

      socket.onerror = () => { if (socket) socket.close(); };
    };

    connect();

    return () => {
      stopped = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (socket) socket.close(1000);
    };
  }, [emergencyId, enabled]);
}
