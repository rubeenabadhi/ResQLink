import { useEffect, useRef } from 'react';
import { getAuthToken } from '../api/client';

// Same "progressive enhancement" shape as useEmergencySocket.js — read that hook's own
// docstring for the full reasoning — but one socket per logged-in USER instead of one per
// emergency room, for things that are not tied to any single emergency. Right now there is
// exactly one such thing: "a call just started ringing for you" (see
// IncomingCallBanner.jsx, and backend/emergencies/services.py's notify_incoming_call()).
//
// Just like the per-emergency socket, this is never the only way the page stays correct:
// if it can't connect, this hook simply never calls onEvent again, and the caller's own
// slower poll is what keeps things right regardless.
const NO_RETRY_CODES = new Set([4401]);
const MAX_BACKOFF_MS = 30000;
const STABLE_MS = 15000;

function wsUrl() {
  const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api';
  const httpOrigin = apiBase.replace(/\/api\/?$/, '');
  const wsOrigin = httpOrigin.replace(/^http/, 'ws');
  const token = getAuthToken();
  return `${wsOrigin}/ws/notifications/?token=${encodeURIComponent(token || '')}`;
}

export default function useUserNotificationSocket(onEvent, enabled = true) {
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;

  useEffect(() => {
    if (!enabled || !getAuthToken()) return undefined;

    let socket = null;
    let retryTimer = null;
    let openedAt = 0;
    let backoff = 1000;
    let stopped = false;

    const connect = () => {
      if (stopped) return;
      socket = new WebSocket(wsUrl());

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
  }, [enabled]);
}
