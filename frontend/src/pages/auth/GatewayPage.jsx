import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { User, ShieldAlert, ArrowRight, Radio, MapPin, Users, HeartHandshake, FileText, ChevronRight } from 'lucide-react';

export default function GatewayPage() {
  const { navigateTo } = useAuth();

  return (
    <div className="animate-fade-in" style={{
      maxWidth: 1000,
      margin: '40px auto 60px',
      padding: '0 20px'
    }}>
      {/* Header Tag and Title */}
      <div style={{ textAlign: 'center', marginBottom: 40 }}>
        <div className="tactical-tag" style={{ marginBottom: 12 }}>
          RESQLINK ID GATEWAY • SECURE PROTOCOL
        </div>
        <h1 style={{
          fontSize: 'clamp(28px, 4vw, 40px)',
          fontWeight: 800,
          color: 'var(--text)',
          letterSpacing: '-0.02em',
          marginBottom: 10
        }}>
          Join ResQLink
        </h1>
        <p style={{ fontSize: 15, color: 'var(--text-2)', maxWidth: 540, margin: '0 auto', lineHeight: 1.6 }}>
          Choose how you want to be part of our emergency response community.
          Tactical dispatch and community resilience connected in real-time.
        </p>
      </div>

      {/* Two Tier Selection Cards */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
        gap: 28,
        marginBottom: 36
      }}>
        {/* Tier 01: Citizen */}
        <div className="glass-card" style={{
          padding: '36px 30px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          border: '1.5px solid var(--border)',
          position: 'relative'
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
              <div style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                background: 'var(--teal-soft)',
                color: 'var(--teal-text)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <User size={22} />
              </div>
              <span className="tactical-tag tactical-tag-green">TIER 01 • CIVILIAN</span>
            </div>

            <h2 style={{ fontSize: 24, fontWeight: 800, color: 'var(--text)', marginBottom: 10 }}>
              Citizen
            </h2>

            <p style={{ fontSize: 14, color: 'var(--text-2)', lineHeight: 1.6, marginBottom: 24 }}>
              Request emergency assistance, track your requests in real-time, and contribute critical neighborhood safety updates.
            </p>

            {/* Checklist */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 30 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: 'var(--text)' }}>
                <Radio size={16} color="var(--teal-text)" /> Instant one-tap SOS dispatch beacon
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: 'var(--text)' }}>
                <MapPin size={16} color="var(--teal-text)" /> Telemetry map tracking of nearest first responders
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: 'var(--text)' }}>
                <Users size={16} color="var(--teal-text)" /> Family safety cluster check-ins
              </div>
            </div>
          </div>

          <button
            onClick={() => navigateTo('register-citizen')}
            className="btn-primary"
            style={{ width: '100%', padding: '13px', background: 'var(--teal)', borderColor: 'var(--teal-hover)' }}
          >
            Register as Citizen <ChevronRight size={16} />
          </button>
        </div>

        {/* Tier 02: Volunteer */}
        <div className="glass-card" style={{
          padding: '36px 30px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          border: '1.5px solid var(--border)',
          position: 'relative'
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
              <div style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                background: 'var(--royal-soft)',
                color: 'var(--royal-text)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <ShieldAlert size={22} />
              </div>
              <span className="tactical-tag tactical-tag-dark">TIER 02 • ACTIVE OPS</span>
            </div>

            <h2 style={{ fontSize: 24, fontWeight: 800, color: 'var(--text)', marginBottom: 10 }}>
              Volunteer
            </h2>

            <p style={{ fontSize: 14, color: 'var(--text-2)', lineHeight: 1.6, marginBottom: 24 }}>
              Help people in need, respond to incident alerts, deploy medical or logistics skills, and mobilize field support teams.
            </p>

            {/* Checklist */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 30 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: 'var(--text)' }}>
                <HeartHandshake size={16} color="var(--royal-text)" /> Field triage & resource dispatch queue
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: 'var(--text)' }}>
                <Radio size={16} color="var(--royal-text)" /> Encrypted peer communications & radio sync
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: 'var(--text)' }}>
                <FileText size={16} color="var(--royal-text)" /> Verified responder credentials & certification logs
              </div>
            </div>
          </div>

          <button
            onClick={() => navigateTo('register-volunteer')}
            className="btn-dark"
            style={{ width: '100%', padding: '13px' }}
          >
            Register as Volunteer <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {/* Bottom Navigation Utilities */}
      <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
        <div style={{ fontSize: 14, color: 'var(--text-2)' }}>
          Already have an account?{' '}
          <button
            onClick={() => navigateTo('login')}
            style={{ background: 'none', border: 'none', color: 'var(--royal-text)', fontWeight: 700, cursor: 'pointer', fontSize: 14 }}
          >
            Log in
          </button>
        </div>

        <button
          onClick={() => navigateTo('home')}
          style={{
            background: 'none',
            border: 'none',
            color: 'var(--red-text)',
            fontSize: 13,
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4
          }}
        >
          Facing an immediate life-threatening emergency? Continue as Guest →
        </button>
      </div>
    </div>
  );
}