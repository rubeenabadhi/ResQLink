// Backend address comes from frontend/.env (VITE_API_BASE_URL). The fallback keeps local development working.
export const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api';

// One-time move of the old resqnet_* keys to resqlink_* so users who are already logged in stay logged in
['access_token', 'refresh_token', 'user', 'theme'].forEach((k) => {
  try {
    const old = localStorage.getItem(`resqnet_${k}`);
    if (old !== null && localStorage.getItem(`resqlink_${k}`) === null) localStorage.setItem(`resqlink_${k}`, old);
    localStorage.removeItem(`resqnet_${k}`);
  } catch { /* storage unavailable: nothing to migrate */ }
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
  '/emergencies/meta/', '/emergencies/guest-report/', '/emergencies/ai-assist/', '/emergencies/gallery/',
];

async function request(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint}`;
  const token = getAuthToken();

  const headers = {
    'Content-Type': 'application/json',
    ...options.headers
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
  deleteAccount: (payload) => request('/accounts/delete-account/', { method: 'POST', body: JSON.stringify(payload) }),

  // Admin panel (all of these need an ADMIN login; the server checks the role on every call)
  adminLogin: (username, password) => request('/accounts/admin/login/', { method: 'POST', body: JSON.stringify({ username, password }) }),
  adminDashboard: (range = 'daily') => request(`/accounts/admin/dashboard/?range=${range}`),
  // params: { q, role, status, ordering, page, page_size }; empty values are dropped from the URL
  adminUsers: (params = {}) => {
    const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));
    return request(`/accounts/admin/users/?${query}`);
  },
  adminUser: (id) => request(`/accounts/admin/users/${id}/`),
  adminBlockUser: (id, reason) => request(`/accounts/admin/users/${id}/block/`, { method: 'POST', body: JSON.stringify({ reason }) }),
  adminUnblockUser: (id) => request(`/accounts/admin/users/${id}/unblock/`, { method: 'POST' }),
  // params: { status: '' | 'ACTIVE' | 'COMPLETED', page, page_size } — the Assignments card on a volunteer's User Details page
  adminUserAssignments: (id, params = {}) => {
    const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));
    return request(`/accounts/admin/users/${id}/assignments/?${query}`);
  },
  adminVerifyVolunteer: (id) => request(`/accounts/admin/volunteers/${id}/verify/`, { method: 'POST' }),
  adminRejectVolunteer: (id, reason) => request(`/accounts/admin/volunteers/${id}/reject/`, { method: 'POST', body: JSON.stringify({ reason }) }),

  // Emergencies
  reportEmergency: (payload) => request('/emergencies/report/', { method: 'POST', body: JSON.stringify(payload) }),
  reportGuestEmergency: (payload) => request('/emergencies/guest-report/', { method: 'POST', body: JSON.stringify(payload) }),
  // token is optional: a logged-in citizen can track their own report with the Tracking ID only
  // (a guest token means a guest lookup, so the login header is skipped; without a token the login identifies the owner)
  trackGuestEmergency: (tracking_id, token) => request(`/emergencies/track/?tracking_id=${encodeURIComponent(tracking_id)}${token ? `&token=${encodeURIComponent(token)}` : ''}`, { skipAuth: Boolean(token) }),
  // A guest (no account) cancels their own open request; the guest token proves it is theirs
  guestCancelEmergency: (payload) => request('/emergencies/track/cancel/', { method: 'POST', skipAuth: true, body: JSON.stringify(payload) }),
  getCitizenHistory: () => request('/emergencies/history/'),
  getCitizenEmergencies: () => request('/emergencies/history/'),
  getCitizenEmergencyDetail: (id) => request(`/emergencies/detail/${id}/`),
  getMetadata: () => request('/emergencies/meta/'),

  // Volunteer availability workflow
  getAvailableEmergencies: () => request('/emergencies/available/'),
  getAvailableEmergencyDetail: (id) => request(`/emergencies/available/${id}/`),
  offerToHelpEmergency: (id) => request(`/emergencies/available/${id}/offer/`, { method: 'POST' }),
  getMyOffers: () => request('/emergencies/my-offers/'),
  // Private voice/video room for one emergency (only the reporter, the confirmed volunteer and admins may ask)
  getCallRoom: (id) => request(`/emergencies/${id}/call-room/`),
  // Incoming-call alerts: ring the others, poll for rings meant for me, hide a ring (join/decline), stop ringing (caller hung up)
  ringCall: (id, mode) => request(`/emergencies/${id}/call-ring/`, { method: 'POST', body: JSON.stringify({ mode }) }),
  getIncomingCalls: () => request('/emergencies/incoming-calls/'),
  dismissCallRing: (ringId) => request(`/emergencies/call-rings/${ringId}/dismiss/`, { method: 'POST' }),
  endCallRing: (ringId) => request(`/emergencies/call-rings/${ringId}/end/`, { method: 'POST' }),

  // In-app chat for one request (after = ISO time, returns only newer messages)
  // Chat: two threads per request. channel = 'REPORTER' (reporter and volunteers) | 'TEAM' (volunteers and coordinator)
  // getMessages without a channel lets the server pick the right starting thread for this person
  getMessages: (id, { channel, after } = {}) => {
    const qs = new URLSearchParams();
    if (channel) qs.set('channel', channel);
    if (after) qs.set('after', after);
    const q = qs.toString();
    return request(`/emergencies/${id}/messages/${q ? `?${q}` : ''}`);
  },
  sendMessage: (id, body, channel) => request(`/emergencies/${id}/messages/`, { method: 'POST', body: JSON.stringify({ body, channel }) }),
  // Marks one thread as read for me (clears its unread badge on every device)
  markChatRead: (id, channel) => request(`/emergencies/${id}/messages/read/`, { method: 'POST', body: JSON.stringify({ channel }) }),
  // Volunteer progress: action = 'on_the_way' | 'arrived' | 'completed'
  volunteerProgress: (id, action, notes = '') => request(`/emergencies/${id}/progress/`, { method: 'POST', body: JSON.stringify({ action, notes }) }),
  // Admin: status = 'VERIFIED' | 'RESOLVED' | 'CANCELLED'
  adminSetStatus: (id, status, notes = '') => request(`/emergencies/admin/emergencies/${id}/status/`, { method: 'POST', body: JSON.stringify({ status, notes }) }),
  // Citizen: edit, cancel, soft delete, feedback
  citizenEditEmergency: (id, payload) => request(`/emergencies/detail/${id}/edit/`, { method: 'PATCH', body: JSON.stringify(payload) }),
  citizenCancelEmergency: (id, reason = '') => request(`/emergencies/detail/${id}/cancel/`, { method: 'POST', body: JSON.stringify({ reason }) }),
  citizenDeleteEmergency: (id) => request(`/emergencies/detail/${id}/remove/`, { method: 'DELETE' }),
  // payload: { rating 1-5, response_helpful true/false/null, responders_courteous 'YES'|'NO'|'NOT_SURE'|'', comment }
  sendFeedback: (id, payload) => request(`/emergencies/${id}/feedback/`, { method: 'POST', body: JSON.stringify(payload) }),

  // Admin side of the same workflow
  // params may include { status, needs_attention } as query filters
  adminEmergencies: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)).toString();
    return request(`/emergencies/admin/emergencies/${qs ? `?${qs}` : ''}`);
  },
  adminEmergencyDetail: (id) => request(`/emergencies/admin/emergencies/${id}/`),
  adminEmergencyOffers: (id) => request(`/emergencies/admin/${id}/offers/`),
  // Response team: Admin adds more volunteers to one request
  adminAvailableVolunteers: (id, params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)).toString();
    return request(`/emergencies/admin/${id}/available-volunteers/${qs ? `?${qs}` : ''}`);
  },
  adminAddTeamMember: (id, payload) => request(`/emergencies/admin/${id}/team/`, { method: 'POST', body: JSON.stringify(payload) }),
  adminRemoveTeamMember: (offerId) => request(`/emergencies/admin/offers/${offerId}/remove/`, { method: 'POST' }),
  adminAssignments: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)).toString();
    return request(`/emergencies/admin/assignments/${qs ? `?${qs}` : ''}`);
  },
  // Admin "Complaints & Feedback": params may include { rating: '1'..'5' | 'LOW', q }
  adminFeedback: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)).toString();
    return request(`/emergencies/admin/feedback/${qs ? `?${qs}` : ''}`);
  },
  adminLiveMonitoring: () => request('/emergencies/admin/monitoring/'),
  adminConfirmOffer: (offerId) => request(`/emergencies/admin/offers/${offerId}/confirm/`, { method: 'POST' }),
  adminDeclineOffer: (offerId) => request(`/emergencies/admin/offers/${offerId}/decline/`, { method: 'POST' }),
  aiAssist: (payload) => request('/emergencies/ai-assist/', { method: 'POST', body: JSON.stringify(payload), skipAuth: true }),
  // isPublic: the uploader's own choice, true by default — a public photo can later show up in
  // the "Our Works" gallery, a private one never leaves this report's own reporter/team/admin view.
  uploadEmergencyPhotos: (trackingId, guestToken, files, isPublic = true) => {
    const form = new FormData();
    form.append('tracking_id', trackingId);
    if (guestToken) form.append('token', guestToken);
    form.append('is_public', isPublic ? 'true' : 'false');
    files.forEach((f) => form.append('images', f));
    return request('/emergencies/media/', { method: 'POST', body: form });
  },
  // Every photo attached to one report (id/size/type/is_public/url, see PhotosPanel in RequestParts.jsx)
  getEmergencyMedia: (id, guestToken) => {
    const qs = guestToken ? `?token=${encodeURIComponent(guestToken)}` : '';
    return request(`/emergencies/${id}/media/${qs}`);
  },
  // One photo's actual bytes. Used as fallback when storage is local disk (cloud URLs load directly).
  getEmergencyMediaBlobUrl: async (id, mediaId, guestToken) => {
    const qs = guestToken ? `?token=${encodeURIComponent(guestToken)}` : '';
    const token = getAuthToken();
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const res = await fetch(`${API_BASE}/emergencies/${id}/media/${mediaId}/${qs}`, { headers });
    if (!res.ok) throw new Error('Could not load photo');
    return URL.createObjectURL(await res.blob());
  },
  deleteEmergencyMedia: (id, mediaId) => request(`/emergencies/${id}/media/${mediaId}/`, { method: 'DELETE' }),
  // Public "Our Works" gallery — no login needed, params: { page, page_size }
  getPublicGallery: (params = {}) => {
    const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));
    return request(`/emergencies/gallery/?${query}`);
  },
  // Admin-only: remove (hide) a volunteer photo from the public "Our Works" gallery
  adminRemoveGalleryPhoto: (mediaId) => request(`/emergencies/gallery/${mediaId}/`, { method: 'DELETE' }),
  // Admin Our Works management page: list all volunteer photos (public + hidden), toggle visibility, or delete
  adminGallery: (params = {}) => {
    if (typeof params === 'string') return request(`/emergencies/admin/gallery/?visibility=${encodeURIComponent(params)}`);
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)).toString();
    return request(`/emergencies/admin/gallery/${qs ? `?${qs}` : ''}`);
  },
  adminSetGalleryVisibility: (mediaId, isPublic) => request(`/emergencies/admin/gallery/${mediaId}/`, { method: 'PATCH', body: JSON.stringify({ is_public: isPublic }) }),
  adminDeleteGalleryPhoto: (mediaId) => request(`/emergencies/admin/gallery/${mediaId}/`, { method: 'DELETE' }),
  // Live in-app notifications (Admin, Volunteer, Citizen)
  getNotifications: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)).toString();
    return request(`/emergencies/notifications/${qs ? `?${qs}` : ''}`);
  },
  getNotificationUnreadCount: () => request('/emergencies/notifications/unread-count/'),
  markNotificationRead: (id) => request(`/emergencies/notifications/${id}/read/`, { method: 'POST' }),
  markAllNotificationsRead: () => request('/emergencies/notifications/read-all/', { method: 'POST' }),
};