import React, { createContext, useContext, useState, useEffect } from 'react';
import { api, getAuthToken, setAuthToken, removeAuthToken } from '../api/client';
import { clearSavedFilters } from '../hooks/usePersistedState.js';

const AuthContext = createContext();

// Page key -> clean URL path. This is what shows in the address bar (e.g. localhost:5173/login).
const PAGE_PATHS = {
  'home': '/',
  'gallery': '/our-works',
  'gateway': '/get-started',
  'login': '/login',
  'register-citizen': '/signup',
  'register-volunteer': '/volunteer-signup',
  'otp-verify': '/verify-otp',
  'success': '/success',
  'forgot-password': '/forgot-password',
  'dashboard': '/dashboard',
  'volunteer-dashboard': '/volunteer/dashboard',
  'volunteer-available': '/volunteer/available-requests',
  'volunteer-available-details': '/volunteer/available-requests/details',
  'volunteer-my-assignments': '/volunteer/my-assignments',
  'guest-track': '/track',
  'report': '/report',
  'profile': '/profile',
  'my-requests': '/my-requests',
  'request-details': '/request-details',
  'request-feedback': '/request-feedback',
  'settings': '/settings',
  'call': '/call',
  'notifications': '/notifications',
  // Admin panel
  'admin-login': '/admin/login',
  'admin-dashboard': '/admin',
  'admin-users': '/admin/users',
  'admin-user-details': '/admin/users/details',
  'admin-emergencies': '/admin/emergencies',
  'admin-emergency-offers': '/admin/emergencies/offers',
  'admin-assignments': '/admin/assignments',
  'admin-assignment-details': '/admin/assignments/details',
  'admin-monitoring': '/admin/monitoring',
  'admin-feedback': '/admin/feedback',
  'admin-our-works': '/admin/our-works',
  'admin-notifications': '/admin/notifications',
  'admin-volunteers': '/admin/volunteers',
};
// Reverse lookup: URL path -> page key
const PATH_PAGES = Object.fromEntries(Object.entries(PAGE_PATHS).map(([page, path]) => [path, page]));

// Pages that need a logged-in user
const PROTECTED_PAGES = [
  'dashboard', 'volunteer-dashboard', 'volunteer-available', 'volunteer-available-details', 'volunteer-my-assignments',
  'profile', 'my-requests', 'request-details', 'request-feedback', 'settings', 'call', 'notifications',
];

// Pages only an ADMIN may open (the server checks the role again on every API call)
const ADMIN_PAGES = ['admin-dashboard', 'admin-users', 'admin-user-details', 'admin-emergencies', 'admin-emergency-offers', 'admin-assignments', 'admin-assignment-details', 'admin-monitoring', 'admin-feedback', 'admin-our-works', 'admin-notifications', 'admin-volunteers'];

// Pages only a VOLUNTEER may open
const VOLUNTEER_PAGES = ['volunteer-dashboard', 'volunteer-available', 'volunteer-available-details', 'volunteer-my-assignments'];

// Pages a logged-in user has no reason to see (they are sent to their dashboard instead)
const GUEST_ONLY_PAGES = ['login', 'register-citizen', 'register-volunteer', 'forgot-password'];

// Role of the saved login ('ADMIN', 'CITIZEN'...). Read from storage because guardPage runs outside React state.
function savedRole() {
  try { return JSON.parse(localStorage.getItem('resqlink_user'))?.role || null; } catch { return null; }
}
// Where a logged-in user's own "Dashboard" link should take them. Exported through the
// provider (below) so any page/component can route a user home without hardcoding 'dashboard'.
const homeFor = (role) => (role === 'ADMIN' ? 'admin-dashboard' : role === 'VOLUNTEER' ? 'volunteer-dashboard' : 'dashboard');

// Decide which page is really allowed, given the login state and the data the page needs.
function guardPage(page, params) {
  const loggedIn = !!getAuthToken();
  const role = savedRole();
  if (ADMIN_PAGES.includes(page)) {
    if (!loggedIn) return 'admin-login';                          // not signed in: admin door
    if (role !== 'ADMIN') return 'dashboard';                     // signed in but not an admin
    if (page === 'admin-user-details' && !params?.id) return 'admin-users';   // details need a user id
    if (page === 'admin-emergency-offers' && !params?.id) return 'admin-emergencies';  // offers need an emergency id
    if (page === 'admin-assignment-details' && !params?.id) return 'admin-emergencies';  // assignment details need an emergency id
    return page;
  }
  if (VOLUNTEER_PAGES.includes(page)) {
    if (!loggedIn) return 'login';                                // not signed in
    if (role !== 'VOLUNTEER') return homeFor(role);                // signed in but not a volunteer
    if (page === 'volunteer-available-details' && !params?.id) return 'volunteer-available';  // details need a request id
    return page;
  }
  if (page === 'admin-login') return loggedIn && role === 'ADMIN' ? 'admin-dashboard' : page;
  if (page === 'dashboard' && loggedIn && (role === 'ADMIN' || role === 'VOLUNTEER')) return homeFor(role);  // each role has its own dashboard
  if (page === 'request-feedback' && loggedIn && !params?.id) return 'my-requests';   // feedback needs a request id
  if (page === 'call' && loggedIn && !params?.id) return homeFor(role);   // a call needs a request id
  if (PROTECTED_PAGES.includes(page) && !loggedIn) return 'login'; // protected pages need a login
  if (GUEST_ONLY_PAGES.includes(page) && loggedIn) return homeFor(role);
  if (page === 'otp-verify' && !params?.email) return 'login';    // OTP page is useless without an email
  return page;
}

// Read the page from the current URL. Params (email, tracking token...) live in history.state,
// NOT in the URL, so secrets never show in the address bar and survive a refresh.
function readLocation() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const params = window.history.state?.params || {};
  return { page: guardPage(PATH_PAGES[path] || 'home', params), params };
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('resqlink_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState(getAuthToken());
  const [loading, setLoading] = useState(false);
  // Start on the page that matches the URL (so a refresh on /login stays on /login)
  const [initial] = useState(readLocation);
  const [currentPage, setCurrentPage] = useState(initial.page);
  const [pageParams, setPageParams] = useState(initial.params);

  // Keep the address bar correct if a guard redirected us (e.g. /dashboard while logged out)
  useEffect(() => {
    const wanted = PAGE_PATHS[initial.page];
    if (window.location.pathname !== wanted) {
      window.history.replaceState({ params: initial.params }, '', wanted);
    }
  }, []);

  // Browser Back / Forward buttons: show the page for the URL we landed on
  useEffect(() => {
    const onPopState = () => {
      const { page, params } = readLocation();
      setCurrentPage(page);
      setPageParams(params);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (token && !user) {
      api.getProfile()
        .then((userData) => {
          setUser(userData);
          localStorage.setItem('resqlink_user', JSON.stringify(userData));
        })
        .catch(() => {
          logout();
        });
    }
  }, [token]);

  // The API layer announces an invalid/expired login: sign out and go to the Home page
  useEffect(() => {
    const onExpired = () => logout();
    window.addEventListener('resqlink:session-expired', onExpired);
    return () => window.removeEventListener('resqlink:session-expired', onExpired);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // replace=true swaps the current history entry (used after login/logout so Back does not return to a stale page)
  const navigateTo = (page, params = {}, { replace = false } = {}) => {
    const target = guardPage(page, params);
    const path = PAGE_PATHS[target] || '/';
    const state = { params: target === page ? params : {} };
    if (replace) window.history.replaceState(state, '', path);
    else window.history.pushState(state, '', path);
    setCurrentPage(target);
    setPageParams(state.params);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLoginSuccess = (loginResponse) => {
    const accessToken = loginResponse.tokens?.access;
    const userData = loginResponse.user;

    setToken(accessToken);
    setUser(userData);
    setAuthToken(accessToken);
    if (loginResponse.tokens?.refresh) {
      localStorage.setItem('resqlink_refresh_token', loginResponse.tokens.refresh);
    }
    localStorage.setItem('resqlink_user', JSON.stringify(userData));
    navigateTo(homeFor(userData?.role), {}, { replace: true });   // admins land on the admin dashboard
  };

  const logout = () => {
    const wasAdmin = savedRole() === 'ADMIN';   // read before the saved login is cleared
    setUser(null);
    setToken(null);
    removeAuthToken();
    clearSavedFilters();   // the next person to log in starts with empty filters
    navigateTo(wasAdmin ? 'admin-login' : 'home', {}, { replace: true });
  };

  const login = async (username, password) => {
    setLoading(true);
    try {
      const res = await api.login(username, password);
      handleLoginSuccess(res);
      return res;
    } finally {
      setLoading(false);
    }
  };

  // Admin door: the server accepts ADMIN accounts only (anyone else gets the same generic error)
  const adminLogin = async (username, password) => {
    setLoading(true);
    try {
      const res = await api.adminLogin(username, password);
      handleLoginSuccess(res);
      return res;
    } finally {
      setLoading(false);
    }
  };

  const loginWithGoogle = async (googleUser) => {
    setLoading(true);
    try {
      const res = await api.googleAuth(googleUser);
      handleLoginSuccess(res);
      return res;
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthContext.Provider value={{
      user,
      token,
      loading,
      currentPage,
      pageParams,
      navigateTo,
      login,
      adminLogin,
      loginWithGoogle,
      handleLoginSuccess,
      logout,
      setUser,
      homeFor
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);