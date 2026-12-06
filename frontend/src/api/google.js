// Real Google sign-in (Google Identity Services). Opens Google's own account-chooser popup.
const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
let scriptPromise = null;

// Load Google's script once. Call this early (page mount) so the popup is not blocked later.
export function loadGoogleScript() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = SCRIPT_SRC; s.async = true; s.defer = true;
      s.onload = () => resolve();
      s.onerror = () => { scriptPromise = null; reject(new Error('Could not load Google sign-in. Check your internet connection.')); };
      document.head.appendChild(s);
    });
  }
  return scriptPromise;
}

// Opens the Google popup and resolves with an access token (the backend verifies it with Google).
export async function requestGoogleAccessToken() {
  if (!CLIENT_ID) throw new Error('Google sign-in is not configured (missing VITE_GOOGLE_CLIENT_ID).');
  await loadGoogleScript();
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: 'openid email profile',
      callback: (resp) => (resp.access_token ? resolve(resp.access_token) : reject(new Error(resp.error_description || 'Google sign-in was cancelled.'))),
      error_callback: (err) => reject(new Error(err?.type === 'popup_closed' ? 'Google sign-in was cancelled.' : 'Google sign-in failed. Please try again.')),
    });
    client.requestAccessToken({ prompt: 'select_account' }); // always show the account chooser
  });
}