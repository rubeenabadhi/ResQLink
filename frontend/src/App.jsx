import React from 'react';
import { useAuth } from './context/AuthContext.jsx';

import Navbar from './components/Navbar.jsx';
import Footer from './components/Footer.jsx';
import ThemeToggle from './components/ThemeToggle.jsx';

import HomePage from './pages/public/HomePage.jsx';
import GatewayPage from './pages/auth/GatewayPage.jsx';
import LoginPage from './pages/auth/LoginPage.jsx';
import CitizenRegister from './pages/auth/CitizenRegister.jsx';
import VolunteerRegister from './pages/auth/VolunteerRegister.jsx';
import OTPVerifyPage from './pages/auth/OTPVerifyPage.jsx';
import SuccessPage from './pages/auth/SuccessPage.jsx';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage.jsx';
import CitizenDashboard from './pages/citizen/CitizenDashboard.jsx';
import GuestTrackPage from './pages/public/GuestTrackPage.jsx';
import ReportEmergencyPage from './pages/public/ReportEmergencyPage.jsx';
import ProfilePage from './pages/common/ProfilePage.jsx';
import MyRequestsPage from './pages/citizen/MyRequestsPage.jsx';
import SettingsPage from './pages/common/SettingsPage.jsx';
import RequestDetailsPage from './pages/citizen/RequestDetailsPage.jsx';
import AdminLoginPage from './pages/admin/AdminLoginPage.jsx';
import AdminDashboardPage from './pages/admin/AdminDashboardPage.jsx';
import AdminUsersPage from './pages/admin/AdminUsersPage.jsx';
import AdminUserDetailsPage from './pages/admin/AdminUserDetailsPage.jsx';

// Auth pages are fullscreen — no Navbar/Footer
const FULLSCREEN_PAGES = [
  'gateway', 'login', 'register-citizen', 'register-volunteer',
  'otp-verify', 'success', 'forgot-password','admin-login', 'admin-dashboard', 'admin-users', 'admin-user-details'

];

function PageRenderer({ page, params }) {
  switch (page) {
    case 'home':               return <HomePage />;
    case 'gateway':            return <GatewayPage />;
    case 'login':              return <LoginPage />;
    case 'register-citizen':   return <CitizenRegister />;
    case 'register-volunteer': return <VolunteerRegister />;
    case 'otp-verify':         return <OTPVerifyPage email={params?.email} />;
    case 'success':            return <SuccessPage />;
    case 'forgot-password':    return <ForgotPasswordPage />;
    case 'dashboard':          return <CitizenDashboard />;
    case 'report':             return <ReportEmergencyPage />;
    case 'profile':            return <ProfilePage />;
    case 'my-requests':        return <MyRequestsPage />;
    case 'request-details':    return <RequestDetailsPage id={params?.id} />;
    case 'settings':           return <SettingsPage />;
    case 'guest-track':        return <GuestTrackPage trackingId={params?.trackingId} guestToken={params?.guestToken} />;
    case 'admin-login':        return <AdminLoginPage />;
    case 'admin-dashboard':    return <AdminDashboardPage />;
    case 'admin-users':        return <AdminUsersPage     />;
    case 'admin-user-details': return <AdminUserDetailsPage />;
    default:                   return <HomePage />;
  }
}

export default function App() {
  const { currentPage, pageParams } = useAuth();
  const isFullscreen = FULLSCREEN_PAGES.includes(currentPage);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      {/* Fullscreen auth pages have no navbar, so the theme switch floats top-right */}
      {isFullscreen && (!currentPage.startsWith('admin-') || currentPage === 'admin-login') && <ThemeToggle floating />}
      {!isFullscreen && <Navbar />}
      <main style={{ flex: 1 }}>
        <PageRenderer page={currentPage} params={pageParams} />
      </main>
      {!isFullscreen && <Footer />}
    </div>
  );
}