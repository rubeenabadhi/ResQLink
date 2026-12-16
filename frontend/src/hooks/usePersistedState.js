import { useEffect, useState } from 'react';

// useState that also remembers its value for the rest of the browser tab session.
// Used for list filters: open a Details page, press Back, and the filters are still set.
// The key must be unique per filter, e.g. 'users.status'.
export const FILTER_STORAGE_PREFIX = 'resqlink.filters.';

export default function usePersistedState(key, initial) {
  const storageKey = FILTER_STORAGE_PREFIX + key;

  // First render: use the saved value if there is one, otherwise the default
  const [value, setValue] = useState(() => {
    try {
      const saved = sessionStorage.getItem(storageKey);
      if (saved !== null) return JSON.parse(saved);
    } catch (e) { /* storage blocked: fall back to the default */ }
    return typeof initial === 'function' ? initial() : initial;
  });

  // Save every change
  useEffect(() => {
    try { sessionStorage.setItem(storageKey, JSON.stringify(value)); } catch (e) { /* ignore */ }
  }, [storageKey, value]);

  return [value, setValue];
}

// Forget all saved filters (called on logout so the next person starts clean)
export function clearSavedFilters() {
  try {
    Object.keys(sessionStorage).filter((k) => k.startsWith(FILTER_STORAGE_PREFIX)).forEach((k) => sessionStorage.removeItem(k));
  } catch (e) { /* ignore */ }
}
