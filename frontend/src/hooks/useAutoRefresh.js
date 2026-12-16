import { useEffect, useRef } from 'react';

// Runs `refresh` every `ms` milliseconds so a page keeps itself up to date without a manual reload.
//  - It only runs while this browser tab is visible, and refreshes once when you come back to the tab.
//  - `enabled = false` switches it off (for example once a request is closed and can no longer change).
//  - The latest `refresh` function is always used, so the timer is not restarted on every render.
export default function useAutoRefresh(refresh, ms = 8000, enabled = true) {
  const latest = useRef(refresh);
  latest.current = refresh;

  useEffect(() => {
    if (!enabled) return undefined;
    const tick = () => { if (document.visibilityState === 'visible') latest.current(); };
    const timer = setInterval(tick, ms);
    document.addEventListener('visibilitychange', tick);   // catch up as soon as the tab is shown again
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
  }, [ms, enabled]);
}
