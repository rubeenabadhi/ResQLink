import React, { useState } from 'react';
import {
  LayoutDashboard, Users, Siren, HeartHandshake, ClipboardList, Radar, Building2, HandCoins, BarChart3,
  MessageSquareWarning, Bell, ScrollText, Settings, LogOut, Menu, X, Camera,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import ThemeToggle from '../ThemeToggle.jsx';
import NotificationBell from '../NotificationBell.jsx';
import { Initials } from './AdminParts.jsx';
import { PAGE_MAX } from '../RequestParts.jsx';

// Menu like the design. Items with `page` work today; the rest are greyed out ("Soon") until built.
const MENU = [
  { group: 'Main', items: [
    { page: 'admin-dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { page: 'admin-users', label: 'User Management', icon: Users },
    { page: 'admin-emergencies', label: 'Emergency Management', icon: Siren },
    { page: 'admin-volunteers', label: 'Volunteer Management', icon: HeartHandshake },
    { page: 'admin-assignments', label: 'Assignment Management', icon: ClipboardList },
    { page: 'admin-monitoring', label: 'Live Monitoring', icon: Radar },
    { label: 'Facilities & Resources', icon: Building2 },
  ] },
  { group: 'Management', items: [
    { label: 'Donations & Funds', icon: HandCoins },
    { label: 'Reports & Analytics', icon: BarChart3 },
    { page: 'admin-feedback', label: 'Complaints & Feedback', icon: MessageSquareWarning },
    { page: 'admin-our-works', label: 'Our Works', icon: Camera },
    { page: 'admin-notifications', label: 'Notifications', icon: Bell },
    { label: 'Activity & Audit Logs', icon: ScrollText },
  ] },
];

const CSS = `
.adm-shell { display: grid; grid-template-columns: 260px minmax(0, 1fr); min-height: 100vh; background: var(--bg); }
.adm-side { background: var(--surface); border-right: 1px solid var(--border); padding: 16px 12px; position: sticky; top: 0;
  height: 100vh; overflow-y: auto; display: flex; flex-direction: column; gap: 2px; z-index: 1200; box-sizing: border-box; }
.adm-nav { display: flex; align-items: center; gap: 10px; width: 100%; padding: 9px 12px; border-radius: 9px; border: none;
  background: none; color: var(--text-2); font-size: 13.5px; font-weight: 600; cursor: pointer; text-align: left; }
.adm-nav:hover:not(:disabled) { background: var(--surface-3); color: var(--text); }
.adm-nav.on { background: var(--navy); color: #fff; box-shadow: inset 0 0 0 1px var(--border-primary); }
.adm-nav:disabled { opacity: .5; cursor: not-allowed; }
.adm-soon { margin-left: auto; font-size: 9px; letter-spacing: .06em; text-transform: uppercase; padding: 2px 6px;
  border-radius: 999px; border: 1px solid var(--border); color: var(--text-3); }
.adm-group { font-size: 10.5px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--text-3); padding: 14px 12px 6px; }
.adm-top { position: sticky; top: 0; z-index: 800; display: flex; align-items: center; gap: 12px; padding: 10px 24px;
  background: var(--surface); border-bottom: 1px solid var(--border); }
.adm-menu { display: none; }
.adm-scrim { display: none; }
/* tighter table cells for tables inside cards */
.adm-compact th, .adm-compact td { padding: 10px 8px; }
/* wide column + narrow column; stacks on smaller screens */
.adm-two { display: grid; gap: 18px; grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr); }
@media (max-width: 1150px) { .adm-two { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 900px) {
  .adm-shell { grid-template-columns: minmax(0, 1fr); }
  .adm-side { position: fixed; left: 0; top: 0; width: 280px; transform: translateX(-105%); transition: transform .2s ease; box-shadow: var(--shadow-lg); }
  .adm-side.open { transform: none; }
  .adm-menu { display: inline-flex; }
  .adm-scrim.open { display: block; position: fixed; inset: 0; background: var(--overlay); z-index: 1100; }
  .adm-top { padding: 10px 16px; }
  .adm-name { display: none; }
}
`;

// Frame for every admin page: sidebar, top bar (breadcrumb, theme switch, admin name) and a page heading.
export default function AdminLayout({ active, title, subtitle, actions, children }) {
  const { user, navigateTo, logout } = useAuth();
  const [open, setOpen] = useState(false);   // sidebar drawer on phones
  const name = [user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.username || 'Admin';
  const go = (page) => { setOpen(false); navigateTo(page); };

  return (
    <div className="adm-shell">
      <style>{CSS}</style>
      <div className={`adm-scrim${open ? ' open' : ''}`} onClick={() => setOpen(false)} />

      <aside className={`adm-side${open ? ' open' : ''}`} aria-label="Admin navigation">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '2px 6px 10px' }}>
          <img src="/branding/resq-logo.png" alt="ResQLink" style={{ height: 34, width: 'auto', display: 'block' }} />
          <button type="button" className="adm-menu" onClick={() => setOpen(false)} aria-label="Close menu"
            style={{ background: 'none', border: 'none', color: 'var(--text)', cursor: 'pointer' }}><X size={20} /></button>
        </div>
        {MENU.map((g) => (
          <React.Fragment key={g.group}>
            <div className="adm-group">{g.group}</div>
            {g.items.map(({ page, label, icon: Icon }) => (page ? (
              <button key={label} type="button" className={`adm-nav${active === page ? ' on' : ''}`}
                aria-current={active === page ? 'page' : undefined} onClick={() => go(page)}>
                <Icon size={17} />{label}
              </button>
            ) : (
              <button key={label} type="button" className="adm-nav" disabled title="Not available yet">
                <Icon size={17} />{label}<span className="adm-soon">Soon</span>
              </button>
            )))}
          </React.Fragment>
        ))}
        <div className="adm-group">System</div>
        <button type="button" className="adm-nav" disabled title="Not available yet"><Settings size={17} />Settings<span className="adm-soon">Soon</span></button>
        <button type="button" className="adm-nav" onClick={logout} style={{ color: 'var(--red-text)' }}><LogOut size={17} />Logout</button>
      </aside>

      <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <header className="adm-top">
          <button type="button" className="adm-menu theme-toggle" onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={18} /></button>
          <div style={{ flex: 1, minWidth: 0, fontSize: 11.5, fontWeight: 700, letterSpacing: '.06em', color: 'var(--text-3)', textTransform: 'uppercase' }}>
            Admin Console › {title}
          </div>
          <ThemeToggle />
          <NotificationBell />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Initials name={name} size={34} />
            <div className="adm-name" style={{ lineHeight: 1.2 }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>{name}</div>
              <div style={{ fontSize: 11, color: 'var(--text-3)' }}>Administrator</div>
            </div>
          </div>
        </header>

        <main className="animate-fade-in" style={{ width: '100%', maxWidth: PAGE_MAX, margin: '0 auto', padding: '24px 24px 48px', boxSizing: 'border-box' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap', marginBottom: 20 }}>
            <div>
              <h1 style={{ margin: 0, fontSize: 26, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.02em' }}>{title}</h1>
              {subtitle && <p style={{ margin: '4px 0 0', color: 'var(--text-2)', fontSize: 14, maxWidth: 680 }}>{subtitle}</p>}
            </div>
            {actions}
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}