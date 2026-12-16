import React from 'react';
import { useAuth } from '../context/AuthContext';
import { LogOut, Bell } from 'lucide-react';
import Avatar from './Avatar.jsx';
import ThemeToggle from './ThemeToggle.jsx';

export default function Navbar() {
  const { user, logout, currentPage, navigateTo, homeFor } = useAuth();

  return (
    <header style={{
      backgroundColor: 'var(--surface)',
      borderBottom: '1px solid var(--border)',
      position: 'sticky',
      top: 0,
      zIndex: 50,
      boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
    }}>
      <div style={{
        maxWidth: 1200,
        margin: '0 auto',
        padding: '14px 20px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between'
      }}>
        {/* Brand Logo */}
        <div
          onClick={() => navigateTo('home')}
          style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}
        >
          {/* Brand logo image from public/branding */}
          <img src="/branding/resq-logo.png" alt="ResQLink" style={{ height: 40, width: 'auto', display: 'block' }} />
          <div>
            <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.02em', lineHeight: 1 }}>
              Res<span style={{ color: 'var(--red-text)' }}>Q</span>Link
            </div>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--royal-text)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
              Emergency Grid
            </div>
          </div>
        </div>

        {/* Center Nav Links: each role gets its own Dashboard plus the pages that matter to it */}
        <nav style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
          {(user
            ? [
                { label: 'Dashboard', page: homeFor(user.role) },
                ...(user.role === 'CITIZEN' ? [{ label: 'My Requests', page: 'my-requests' }] : []),
                ...(user.role === 'VOLUNTEER' ? [
                  { label: 'Available Requests', page: 'volunteer-available' },
                  { label: 'My Assignments', page: 'volunteer-my-assignments' },
                ] : []),
              ]
            : [{ label: 'Home', page: 'home' }]
          ).map((item) => (
            <button
              key={item.page}
              onClick={() => navigateTo(item.page)}
              style={{
                background: 'none', border: 'none', cursor: 'pointer', fontSize: 14,
                fontWeight: currentPage === item.page ? 700 : 500,
                color: currentPage === item.page ? 'var(--red-text)' : 'var(--text-2)'
              }}
            >
              {item.label}
            </button>
          ))}
          <button onClick={() => navigateTo('home')} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 14, fontWeight: 500, color: 'var(--text-2)' }}>About</button>
          <button onClick={() => navigateTo('home')} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 14, fontWeight: 500, color: 'var(--text-2)' }}>How It Works</button>
          <button onClick={() => navigateTo('home')} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 14, fontWeight: 500, color: 'var(--text-2)' }}>Contact</button>
        </nav>

        {/* Right CTA Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          {user ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <ThemeToggle />
              {/* Notification bell: icon only for now (notifications come later) */}
              <button
                type="button"
                title="Notifications"
                aria-label="Notifications"
                style={{
                  position: 'relative', width: 36, height: 36, borderRadius: 8, border: '1px solid var(--border)',
                  background: 'var(--surface-2)', color: 'var(--text-2)', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center'
                }}
              >
                <Bell size={17} />
              </button>
              <button
                onClick={() => navigateTo('profile')}
                title="My Profile"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '6px 12px',
                  borderRadius: 8,
                  border: '1px solid var(--border)',
                  background: 'var(--surface-2)',
                  cursor: 'pointer'
                }}
              >
                <Avatar user={user} size={28} version={user.avatar_v || 0} />
                <div style={{ textAlign: 'left' }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>{user.first_name || user.username}</div>
                  <div style={{ fontSize: 10, fontWeight: 600, color: user.role === 'VOLUNTEER' ? 'var(--royal-text)' : 'var(--teal-text)' }}>
                    {user.role}
                  </div>
                </div>
              </button>
              <button
                onClick={logout}
                title="Logout"
                style={{
                  background: 'var(--red-soft)',
                  border: 'none',
                  color: 'var(--red-text)',
                  padding: '8px',
                  borderRadius: 8,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <LogOut size={16} />
              </button>
            </div>
          ) : (
            <>
              <ThemeToggle />
              <button
                onClick={() => navigateTo('login')}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 14,
                  fontWeight: 600,
                  color: 'var(--text)',
                  padding: '8px 12px'
                }}
              >
                Log In
              </button>
              <button
                onClick={() => navigateTo('gateway')}
                className="btn-dark"
                style={{ fontSize: 13, padding: '9px 18px', borderRadius: 8 }}
              >
                Sign Up
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}