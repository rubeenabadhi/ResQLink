// Backend address comes from frontend/.env (VITE_API_BASE_URL). The fallback keeps local development working.
const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api';

// One-time move of the old resqnet_* keys to resqlink_* so users who are already logged in stay logged in
['access_token', 'refresh_token', 'user', 'theme'].forEach((k) => {
  try {
    const old = localStorage.getItem(`resqnet_${k}`);
    if (old !== null && localStorage.getItem(`resqlink_${k}`) === null) localStorage.setItem(`resqlink_${k}`, old);
    localStorage.removeItem(`resqnet_${k}`);
  } catch (e) { /* storage unavailable: nothing to migrate */ }
});

export const getAuthToken = () => localStorage.getItem('resqlink_access_token');
export const setAuthToken = (token) => localStorage.setItem('resqlink_access_token', token);
export const removeAuthToken = () => {
  localStorage.removeItem('resqlink_access_token');
  localStorage.removeItem('resqlink_refresh_token');
  localStorage.removeItem('resqlink_user');
};

// Public endpoints never need the login token. Sending an old/expired token to them makes the server
// answer 401 even though they are open to everyone (this is what broke the Home page after a DB reset).
const PUBLIC_ENDPOINTS = [
  '/accounts/login/', '/accounts/admin/login/', '/accounts/register/', '/accounts/google/', '/accounts/verify-email-otp/',
  '/accounts/resend-otp/', '/accounts/forgot-password/', '/accounts/reset-password/',
  '/emergencies/meta/', '/emergencies/guest-report/', '/emergencies/ai-assist/',
];

async function request(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint}`;
  const token = getAuthToken();

  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };

  // multipart uploads: the browser must set the Content-Type (with its boundary) itself
  if (options.body instanceof FormData) {
    delete headers['Content-Type'];
  }

  const isPublic = PUBLIC_ENDPOINTS.some((p) => endpoint.startsWith(p));
  const sentToken = Boolean(token && !options.skipAuth && !isPublic);
  if (sentToken) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    ...options,
    headers
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    // The saved login is no longer valid (expired, or the account was removed): sign out cleanly
    if (response.status === 401 && sentToken) window.dispatchEvent(new Event('resqlink:session-expired'));
    const errorMsg = data.detail || data.error || (typeof data === 'object' ? Object.values(data)[0] : 'An error occurred');
    const err = new Error(Array.isArray(errorMsg) ? errorMsg[0] : errorMsg);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export const api = {
  // Accounts & Auth
  registerCitizen: (payload) => request('/accounts/register/citizen/', { method: 'POST', body: JSON.stringify(payload) }),
  registerVolunteer: (payload) => request('/accounts/register/volunteer/', { method: 'POST', body: JSON.stringify(payload) }),
  login: (username, password) => request('/accounts/login/', { method: 'POST', body: JSON.stringify({ username, password }) }),
  googleAuth: (payload) => request('/accounts/google/', { method: 'POST', body: JSON.stringify(payload) }),
  verifyEmailOTP: (email, otp) => request('/accounts/verify-email-otp/', { method: 'POST', body: JSON.stringify({ email, otp }) }),
  resendOTP: (email, purpose = 'REGISTRATION') => request('/accounts/resend-otp/', { method: 'POST', body: JSON.stringify({ email, purpose }) }),
  forgotPassword: (email) => request('/accounts/forgot-password/', { method: 'POST', body: JSON.stringify({ email }) }),
  resetPassword: (payload) => request('/accounts/reset-password/', { method: 'POST', body: JSON.stringify(payload) }),
  getProfile: () => request('/accounts/profile/'),
  updateProfile: (payload) => request('/accounts/profile/', { method: 'PATCH', body: JSON.stringify(payload) }),
  // Profile picture: upload (multipart), remove, and fetch as a blob (the file is private, so it needs the login header)
  uploadAvatar: (file) => {
    const form = new FormData();
    form.append('avatar', file);
    return request('/accounts/profile/avatar/', { method: 'POST', body: form });
  },
  deleteAvatar: () => request('/accounts/profile/avatar/', { method: 'DELETE' }),
  getAvatarBlob: async () => {
    const res = await fetch(`${API_BASE}/accounts/profile/avatar/`, { headers: { Authorization: `Bearer ${getAuthToken()}` } });
    if (!res.ok) throw new Error('No avatar');
    return URL.createObjectURL(await res.blob());
  },
  changePassword: (payload) => request('/accounts/change-password/', { method: 'POST', body: JSON.stringify(payload) }),

  // Admin panel (all of these need an ADMIN login; the server checks the role on every call)
  adminLogin: (username, password) => request('/accounts/admin/login/', { method: 'POST', body: JSON.stringify({ username, password }) }),
  adminDashboard: (range = 'daily') => request(`/accounts/admin/dashboard/?range=${range}`),
  // params: { q, role, status, ordering, page, page_size }; empty values are dropped from the URL
  adminUsers: (params = {}) => {
    const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null));
    return request(`/accounts/admin/users/?${query}`);
  },
  adminUser: (id) => request(`/accounts/admin/users/${id}/`),
  adminBlockUser: (id, reason) => request(`/accounts/admin/users/${id}/block/`, { method: 'POST', body: JSON.stringify({ reason }) }),
  adminUnblockUser: (id) => request(`/accounts/admin/users/${id}/unblock/`, { method: 'POST' }),
  adminVerifyVolunteer: (id) => request(`/accounts/admin/volunteers/${id}/verify/`, { method: 'POST' }),

  // Emergencies
  reportEmergency: (payload) => request('/emergencies/report/', { method: 'POST', body: JSON.stringify(payload) }),
  reportGuestEmergency: (payload) => request('/emergencies/guest-report/', { method: 'POST', body: JSON.stringify(payload) }),
  // token is optional: a logged-in citizen can track their own report with the Tracking ID only
  // (a guest token means a guest lookup, so the login header is skipped; without a token the login identifies the owner)
  trackGuestEmergency: (tracking_id, token) => request(`/emergencies/track/?tracking_id=${encodeURIComponent(tracking_id)}${token ? `&token=${encodeURIComponent(token)}` : ''}`, { skipAuth: Boolean(token) }),
  getCitizenHistory: () => request('/emergencies/history/'),
  getCitizenEmergencies: () => request('/emergencies/history/'),
  getCitizenEmergencyDetail: (id) => request(`/emergencies/detail/${id}/`),
  getMetadata: () => request('/emergencies/meta/'),
  aiAssist: (payload) => request('/emergencies/ai-assist/', { method: 'POST', body: JSON.stringify(payload), skipAuth: true }),
  uploadEmergencyPhotos: (trackingId, guestToken, files) => {
    const form = new FormData();
    form.append('tracking_id', trackingId);
    if (guestToken) form.append('token', guestToken);
    files.forEach((f) => form.append('images', f));
    return request('/emergencies/media/', { method: 'POST', body: form });
  },
};