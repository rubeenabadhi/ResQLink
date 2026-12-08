import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
  ChevronRight,
  Clock,
  MapPin,
  Users,
  Phone
} from 'lucide-react';
import { api } from '../../api/client';
import { iconFor } from '../../components/categoryIcons';

export default function HomePage() {
  const { navigateTo } = useAuth();
  // Categories come from the database (the Admin manages them), not from this file
  const [categories, setCategories] = useState([]);
  // Only 8 categories are shown first; the "View all" button shows the rest
  const [showAll, setShowAll] = useState(false);
  const visibleCategories = showAll ? categories : categories.slice(0, 8);

  useEffect(() => {
    api.getMetadata()
      .then((meta) => setCategories(meta.categories || []))
      .catch(() => setCategories([]));
  }, []);

  // One report page for guests and citizens: no duplicate workflow on the home page
  const openReport = (code) => navigateTo('report', code ? { category: code } : {});

  return (
    <div className="animate-fade-in" style={{ paddingBottom: 60 }}>
      {/* small local styles: pulsing dot + card lift on hover */}
      <style>{`
        @keyframes rqPulse { 0%{box-shadow:0 0 0 0 rgba(45,212,191,.7)} 70%{box-shadow:0 0 0 10px rgba(45,212,191,0)} 100%{box-shadow:0 0 0 0 rgba(45,212,191,0)} }
        .rq-pulse { animation: rqPulse 2s infinite; }
        .glass-card { transition: transform .2s ease, box-shadow .2s ease; }
        .glass-card:hover { transform: translateY(-4px); box-shadow: var(--shadow-lg); }
        @media (prefers-reduced-motion: reduce) { .rq-pulse { animation: none; } .glass-card { transition: none; } }
      `}</style>
      {/* Hero: full-width photo with a dark overlay.
          Put your own photo at  public/branding/hero.jpg  (it is used first).
          If that file is missing, the photo below is shown; if the internet is off, the navy gradient shows. */}
      <section className="rq-hero" style={{
        position: 'relative',
        color: '#fff',
        backgroundColor: '#0B2140',
        backgroundImage: [
          'linear-gradient(100deg, rgba(8,24,48,0.94) 0%, rgba(8,24,48,0.78) 45%, rgba(8,24,48,0.35) 100%)',
          "url('/branding/hero.png')",
          "url('https://images.unsplash.com/photo-1593113598332-cd288d649433?auto=format&fit=crop&w=1800&q=80')",
          'linear-gradient(135deg, #0B2140 0%, #1D4E89 100%)'
        ].join(', '),
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        padding: '96px 20px 120px',
        overflow: 'hidden'
      }}>
        {/* soft glow shapes */}
        <div aria-hidden="true" style={{ position: 'absolute', right: -120, top: -120, width: 420, height: 420, borderRadius: '50%', background: 'radial-gradient(circle, rgba(20,184,166,0.35), transparent 70%)' }} />
        <div aria-hidden="true" style={{ position: 'absolute', left: -140, bottom: -160, width: 420, height: 420, borderRadius: '50%', background: 'radial-gradient(circle, rgba(220,38,38,0.25), transparent 70%)' }} />

        <div style={{ position: 'relative', maxWidth: 1200, margin: '0 auto' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '6px 14px', borderRadius: 999, background: 'rgba(255,255,255,0.10)', border: '1px solid rgba(255,255,255,0.22)', backdropFilter: 'blur(6px)', marginBottom: 22 }}>
            <span className="rq-pulse" style={{ width: 8, height: 8, borderRadius: '50%', background: '#2DD4BF', display: 'inline-block' }} />
            <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: '#CFFAF3' }}>
              Emergency response &amp; relief network
            </span>
          </div>

          <h1 style={{ fontSize: 'clamp(40px, 6.4vw, 78px)', fontWeight: 800, lineHeight: 1.05, letterSpacing: '-0.035em', margin: '0 0 22px', maxWidth: 820 }}>
            Help is closer<br />
            <span style={{ background: 'linear-gradient(90deg, #5EEAD4, #93C5FD)', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }}>than you think.</span>
          </h1>

          <p style={{ fontSize: 'clamp(16px, 2vw, 20px)', lineHeight: 1.6, color: 'rgba(255,255,255,0.82)', maxWidth: 560, margin: '0 0 34px' }}>
            Report an emergency in under a minute, from anywhere. Verified volunteers and coordinators near the spot are alerted so help reaches people faster.
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginBottom: 18 }}>
            <button onClick={() => openReport()} className="btn-danger" style={{ fontSize: 16, padding: '15px 30px', borderRadius: 12, boxShadow: '0 10px 30px -8px rgba(220,38,38,0.7)' }}>
              <AlertTriangle size={19} /> Request Emergency Help
            </button>
            <button onClick={() => navigateTo('gateway')} style={{ fontSize: 16, padding: '15px 30px', borderRadius: 12, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700, color: '#fff', background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.35)', backdropFilter: 'blur(6px)' }}>
              <ShieldCheck size={19} /> Become a Volunteer
            </button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px 22px' }}>
            <button onClick={() => openReport()} style={{ background: 'none', border: 'none', color: '#FCA5A5', fontSize: 14, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, padding: 0 }}>
              Continue as guest &bull; no registration needed for emergency help <ChevronRight size={15} />
            </button>
            <button onClick={() => navigateTo('guest-track')} style={{ background: 'none', border: 'none', color: '#5EEAD4', fontSize: 14, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, padding: 0 }}>
              Track an existing emergency <ChevronRight size={15} />
            </button>
          </div>
        </div>
      </section>

      {/* Highlights strip that overlaps the hero */}
      <section style={{ maxWidth: 1100, margin: '-56px auto 0', padding: '0 20px', position: 'relative', zIndex: 2 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 0, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 18, boxShadow: 'var(--shadow-lg)', overflow: 'hidden' }}>
          {[
            { icon: Clock, title: 'Under 60 seconds', text: 'Fast report form with AI safety tips' },
            { icon: MapPin, title: 'Any location', text: 'Search a place, tap the map or use GPS' },
            { icon: Users, title: 'Verified volunteers', text: 'Local responders matched by coordinators' },
            { icon: Phone, title: 'No account needed', text: 'Guests can report and track by ID' }
          ].map(({ icon: Icon, title, text }, i) => (
            <div key={title} style={{ padding: '22px 22px', display: 'flex', gap: 14, alignItems: 'flex-start', borderLeft: i ? '1px solid var(--border)' : 'none' }}>
              <span style={{ width: 42, height: 42, borderRadius: 12, background: 'var(--teal-soft)', color: 'var(--teal-text)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon size={20} /></span>
              <div>
                <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>{title}</div>
                <div style={{ fontSize: 12.5, color: 'var(--text-2)', marginTop: 2, lineHeight: 1.45 }}>{text}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Emergency Categories Section */}
      <section style={{ maxWidth: 1200, margin: '60px auto 0', padding: '0 20px' }}>
        <div style={{ marginBottom: 24 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--royal-text)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 4 }}>
            Fast Coordination
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <h2 style={{ fontSize: 26, fontWeight: 800, color: 'var(--text)' }}>Emergency Categories</h2>
            <span style={{ fontSize: 13, color: 'var(--text-2)' }}>Select an immediate category for fast-track dispatch</span>
          </div>
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: 20
        }}>
          {visibleCategories.map((cat) => {
            const Icon = iconFor(cat.icon);
            const urgent = cat.default_severity === 'CRITICAL' || cat.default_severity === 'HIGH';
            return (
              <div
                key={cat.code}
                className="glass-card"
                onClick={() => openReport(cat.code)}
                style={{ padding: '24px 20px', cursor: 'pointer' }}
              >
                <div style={{
                  width: 48, height: 48, borderRadius: 12,
                  backgroundColor: urgent ? 'var(--red-soft)' : 'var(--teal-soft)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16
                }}>
                  <Icon size={24} color={urgent ? 'var(--red-text)' : 'var(--teal-text)'} />
                </div>
                <h3 style={{ fontSize: 17, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>
                  {cat.name}
                </h3>
                <p style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.5, marginBottom: 18 }}>
                  {cat.description}
                </p>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--red-text)', display: 'flex', alignItems: 'center', gap: 4 }}>
                  Request Aid <ArrowRight size={14} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {categories.length > 8 && (
        <div style={{ maxWidth: 1200, margin: '22px auto 0', padding: '0 20px', textAlign: 'center' }}>
          <button className="btn-outline" onClick={() => setShowAll((v) => !v)} style={{ padding: '9px 22px', borderRadius: 10, fontSize: 13 }}>
            {showAll ? 'Show less' : `View all ${categories.length} categories`}
          </button>
        </div>
      )}

      {/* How ResQLink Works Section */}
      <section style={{ maxWidth: 1200, margin: '80px auto 0', padding: '0 20px' }}>
        <div style={{ textAlign: 'center', marginBottom: 40 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--teal-text)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6 }}>
            Deployment Pipeline
          </div>
          <h2 style={{ fontSize: 28, fontWeight: 800, color: 'var(--text)', marginBottom: 8 }}>
            How ResQLink Works
          </h2>
          <p style={{ fontSize: 14, color: 'var(--text-2)' }}>
            A simple, rapid framework designed to deliver assistance without delay.
          </p>
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          gap: 24
        }}>
          {/* Step 1 */}
          <div className="glass-card" style={{ padding: '28px 24px', position: 'relative' }}>
            <div style={{ fontSize: 32, fontWeight: 800, color: 'var(--border-primary)', marginBottom: 12 }}>01</div>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>
              Report Emergency
            </h3>
            <p style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.6 }}>
              Submit critical incident details, location, and urgency in under 60 seconds with or without an account.
            </p>
          </div>

          {/* Step 2 */}
          <div className="glass-card" style={{ padding: '28px 24px', position: 'relative' }}>
            <div style={{ fontSize: 32, fontWeight: 800, color: 'var(--border-primary)', marginBottom: 12 }}>02</div>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>
              Coordinator Verifies
            </h3>
            <p style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.6 }}>
              Dedicated regional coordinators confirm reports and instantly match requests with nearby, qualified responders.
            </p>
          </div>

          {/* Step 3 */}
          <div className="glass-card" style={{ padding: '28px 24px', position: 'relative' }}>
            <div style={{ fontSize: 32, fontWeight: 800, color: 'var(--border-primary)', marginBottom: 12 }}>03</div>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>
              Volunteer Provides Help
            </h3>
            <p style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.6 }}>
              Verified local volunteers mobilize to evacuate with supplies and provide clear status updates until complete resolution.
            </p>
          </div>
        </div>
      </section>

      {/* CTA Banner */}
      <section style={{ maxWidth: 1200, margin: '70px auto 0', padding: '0 20px' }}>
        <div style={{
          background: 'linear-gradient(135deg, var(--navy) 0%, var(--navy-2) 100%)',
          borderRadius: 20,
          padding: '48px 36px',
          color: '#ffffff',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 24,
          boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.3)'
        }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#8DBBF0', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6 }}>
              Join the Frontline
            </div>
            <h2 style={{ fontSize: 26, fontWeight: 800, color: '#ffffff', marginBottom: 8 }}>
              Be the reason someone gets help.
            </h2>
            <p style={{ fontSize: 14, color: 'var(--text-3)', maxWidth: 500 }}>
              Join hundreds of trained community members, medics, and boat owners volunteered ready to step in when crises strike.
            </p>
          </div>
          <button
            onClick={() => navigateTo('gateway')}
            className="btn-teal"
            style={{ fontSize: 15, padding: '13px 26px' }}
          >
            Join as a Volunteer <ArrowRight size={16} />
          </button>
        </div>
      </section>
    </div>
  );
}