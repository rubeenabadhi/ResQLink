import React from 'react';
import { useAuth } from '../context/AuthContext';
import { PhoneCall, Radio, CheckCircle2 } from 'lucide-react';

export default function Footer() {
  const { navigateTo } = useAuth();

  return (
    <footer style={{
      backgroundColor: 'var(--navy)',
      color: 'var(--text-3)',
      borderTop: '1px solid var(--navy-2)',
      padding: '48px 20px 24px',
      marginTop: 'auto'
    }}>
      <div style={{ maxWidth: 1200, margin: '0 auto' }}>
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: 36,
          marginBottom: 40
        }}>
          {/* Column 1: Brand */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <img src="/branding/resq-logo.png" alt="ResQLink" style={{ height: 34, width: 'auto', display: 'block' }} />
              <span style={{ fontSize: 18, fontWeight: 800, color: '#ffffff' }}>
                Res<span style={{ color: 'var(--red-text)' }}>Q</span>Link
              </span>
            </div>
            <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--text-3)', marginBottom: 16 }}>
              Community-driven humanitarian response platform bridging citizens, certified responders, and relief resources during urgent crises.
            </p>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'rgba(16, 185, 129, 0.1)', padding: '4px 10px', borderRadius: 6, border: '1px solid rgba(16, 185, 129, 0.2)' }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--teal)', display: 'inline-block' }}></span>
              <span style={{ fontSize: 11, fontWeight: 600, color: '#5EEAD4' }}>Network Status: Operational</span>
            </div>
          </div>

          {/* Column 2: Quick Links */}
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#ffffff', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 16 }}>
              Platform Navigation
            </div>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
              <li>
                <button onClick={() => navigateTo('home')} style={{ background: 'none', border: 'none', color: 'var(--text-3)', cursor: 'pointer', textAlign: 'left', padding: 0 }}>
                  Home & Live Beacon
                </button>
              </li>
              <li>
                <button onClick={() => navigateTo('gateway')} style={{ background: 'none', border: 'none', color: 'var(--text-3)', cursor: 'pointer', textAlign: 'left', padding: 0 }}>
                  Join as Citizen (Tier 01)
                </button>
              </li>
              <li>
                <button onClick={() => navigateTo('gateway')} style={{ background: 'none', border: 'none', color: 'var(--text-3)', cursor: 'pointer', textAlign: 'left', padding: 0 }}>
                  Become a Volunteer (Tier 02)
                </button>
              </li>
              <li>
                <button onClick={() => navigateTo('guest-track')} style={{ background: 'none', border: 'none', color: 'var(--text-3)', cursor: 'pointer', textAlign: 'left', padding: 0 }}>
                  Guest Emergency Tracking
                </button>
              </li>
            </ul>
          </div>

          {/* Column 3: Emergency Dispatch Numbers */}
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#ffffff', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 16 }}>
              Emergency Hotlines
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#FCA5A5', fontWeight: 700 }}>
                <PhoneCall size={16} /> National Emergency: 112
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#8DBBF0' }}>
                <Radio size={16} /> Medical Dispatch: 108
              </div>
              <div style={{ color: 'var(--text-3)', fontSize: 12, marginTop: 4 }}>
                ResQLink Operations: ops@resqlink.org
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Bar */}
        <div style={{
          borderTop: '1px solid var(--navy-2)',
          paddingTop: 20,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          fontSize: 12,
          color: 'var(--text-2)'
        }}>
          <div>© {new Date().getFullYear()} ResQLink Operations & Logistics Network. All rights reserved.</div>
          <div style={{ display: 'flex', gap: 20 }}>
            <span>Privacy Policy</span>
            <span>Security Protocols</span>
            <span>Terms of Service</span>
          </div>
        </div>
      </div>
    </footer>
  );
}