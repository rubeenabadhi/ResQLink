// Import React
import React from 'react';
// Auth context hook: gives the current page name and its params
import { useAuth } from './context/AuthContext.jsx';
import { NotificationsProvider } from './context/NotificationsContext.jsx';

// Shared layout components (used only on normal user pages)
import Navbar from './components/Navbar.jsx';
import Footer from './components/Footer.jsx';
import ThemeToggle from './components/ThemeToggle.jsx';
import IncomingCallBanner from './components/IncomingCallBanner.jsx';

// Public pages
import HomePage from './pages/public/HomePage.jsx';
import GalleryPage from './pages/public/GalleryPage.jsx';
import GuestTrackPage from './pages/public/GuestTrackPage.jsx';
import ReportEmergencyPage from './pages/public/ReportEmergencyPage.jsx';

// Auth pages (login, registration, OTP, etc.)
import GatewayPage from './pages/auth/GatewayPage.jsx';
import LoginPage from './pages/auth/LoginPage.jsx';
import CitizenRegister from './pages/auth/CitizenRegister.jsx';
import VolunteerRegister from './pages/auth/VolunteerRegister.jsx';
import OTPVerifyPage from './pages/auth/OTPVerifyPage.jsx';
import SuccessPage from './pages/auth/SuccessPage.jsx';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage.jsx';

// Citizen (user) pages
import CitizenDashboard from './pages/citizen/CitizenDashboard.jsx';
import MyRequestsPage from './pages/citizen/MyRequestsPage.jsx';
import RequestDetailsPage from './pages/citizen/RequestDetailsPage.jsx';
import RequestFeedbackPage from './pages/citizen/RequestFeedbackPage.jsx';

// Pages shared by all roles
import ProfilePage from './pages/common/ProfilePage.jsx';
import CallPage from './pages/common/CallPage.jsx';
import SettingsPage from './pages/common/SettingsPage.jsx';
import NotificationsPage from './pages/common/NotificationsPage.jsx';

// Volunteer pages
import VolunteerDashboard from './pages/volunteer/VolunteerDashboard.jsx';
import AvailableRequestsPage from './pages/volunteer/AvailableRequestsPage.jsx';
import AvailableRequestDetailPage from './pages/volunteer/AvailableRequestDetailPage.jsx';
import MyAssignmentsPage from './pages/volunteer/MyAssignmentsPage.jsx';
// ConfirmAvailabilityModal is not a page: it is imported inside AvailableRequestDetailPage, so it is not needed here

// Admin pages
import AdminLoginPage from './pages/admin/AdminLoginPage.jsx';
import AdminDashboardPage from './pages/admin/AdminDashboardPage.jsx';
import AdminUsersPage from './pages/admin/AdminUsersPage.jsx';
import AdminUserDetailsPage from './pages/admin/AdminUserDetailsPage.jsx';
import AdminEmergencyRequestsPage from './pages/admin/AdminEmergencyRequestsPage.jsx';
import AdminEmergencyOffersPage from './pages/admin/AdminEmergencyOffersPage.jsx';
import AdminAssignmentsPage from './pages/admin/AdminAssignmentsPage.jsx';
import AdminAssignmentDetailsPage from './pages/admin/AdminAssignmentDetailsPage.jsx';
import AdminLiveMonitoringPage from './pages/admin/AdminLiveMonitoringPage.jsx';
import AdminFeedbackPage from './pages/admin/AdminFeedbackPage.jsx';
import AdminOurWorksPage from './pages/admin/AdminOurWorksPage.jsx';
import AdminNotificationsPage from './pages/admin/AdminNotificationsPage.jsx';
import AdminVolunteersPage from './pages/admin/AdminVolunteerManagementPage.jsx';

// Auth pages that must not show the Navbar/Footer.
// Admin pages are NOT listed here: anything starting with 'admin-' is detected automatically below.
const FULLSCREEN_PAGES = [
  'gateway', 'login', 'register-citizen', 'register-volunteer',
  'otp-verify', 'success', 'forgot-password', 'call',
];

// Picks which page component to render based on the current page name
function PageRenderer({ page, params }) {
  switch (page) {
    // Public pages
    case 'home':               return <HomePage />;
    case 'gallery':            return <GalleryPage />;
    case 'report':             return <ReportEmergencyPage />;
    case 'guest-track':        return <GuestTrackPage trackingId={params?.trackingId} guestToken={params?.guestToken} />;

    // Auth pages
    case 'gateway':            return <GatewayPage />;
    case 'login':              return <LoginPage />;
    case 'register-citizen':   return <CitizenRegister />;
    case 'register-volunteer': return <VolunteerRegister />;
    case 'otp-verify':         return <OTPVerifyPage email={params?.email} />;
    case 'success':            return <SuccessPage />;
    case 'forgot-password':    return <ForgotPasswordPage />;

    // Citizen pages
    case 'dashboard':          return <CitizenDashboard />;
    case 'my-requests':        return <MyRequestsPage />;
    case 'request-details':    return <RequestDetailsPage id={params?.id} />;
    case 'request-feedback':   return <RequestFeedbackPage id={params?.id} />;

    // Shared pages
    case 'profile':            return <ProfilePage />;
    case 'settings':           return <SettingsPage />;
    case 'call':               return <CallPage />;
    case 'notifications':      return <NotificationsPage />;

    // Volunteer pages
    case 'volunteer-dashboard': return <VolunteerDashboard />;
    // Case names must match the page keys in AuthContext (PAGE_PATHS)
    case 'volunteer-available':         return <AvailableRequestsPage />;
    case 'volunteer-available-details': return <AvailableRequestDetailPage id={params?.id} />;
    case 'volunteer-my-assignments':    return <MyAssignmentsPage />;

    // Admin pages
    case 'admin-login':            return <AdminLoginPage />;
    case 'admin-dashboard':        return <AdminDashboardPage />;
    case 'admin-users':            return <AdminUsersPage />;
    case 'admin-user-details':     return <AdminUserDetailsPage />;
    case 'admin-emergencies':      return <AdminEmergencyRequestsPage />;
    case 'admin-emergency-offers': return <AdminEmergencyOffersPage />;
    case 'admin-assignments':      return <AdminAssignmentsPage />;
    case 'admin-assignment-details': return <AdminAssignmentDetailsPage />;
    case 'admin-monitoring':       return <AdminLiveMonitoringPage />;
    case 'admin-feedback':         return <AdminFeedbackPage />;
    case 'admin-our-works':        return <AdminOurWorksPage />;
    case 'admin-notifications':    return <AdminNotificationsPage />;
    case 'admin-volunteers':       return <AdminVolunteersPage />;

    // Unknown page name falls back to Home
    default:                   return <HomePage />;
  }
}

// Main App component: decides the overall layout
export default function App() {
  // Current page name and the params passed along with it
  const { currentPage, pageParams } = useAuth();

  // Any page starting with 'admin-' is an admin page (AdminLayout has its own sidebar)
  const isAdminPage = currentPage.startsWith('admin-');

  // Auth pages and admin pages hide the user Navbar/Footer
  const isFullscreen = FULLSCREEN_PAGES.includes(currentPage) || isAdminPage;

  return (
    <NotificationsProvider>
      <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
        {/* Floating theme switch only on auth pages and admin login (other admin pages have it in AdminLayout) */}
        {isFullscreen && (!isAdminPage || currentPage === 'admin-login') && currentPage !== 'call' && <ThemeToggle floating />}

        {/* Shows a ringing banner on any page when someone calls this user */}
        <IncomingCallBanner />

        {/* Navbar only on normal user pages */}
        {!isFullscreen && <Navbar />}

        {/* The selected page is rendered here */}
        <main style={{ flex: 1 }}>
          <PageRenderer page={currentPage} params={pageParams} />
        </main>

        {/* Footer only on normal user pages */}
        {!isFullscreen && <Footer />}
      </div>
    </NotificationsProvider>
  );
}