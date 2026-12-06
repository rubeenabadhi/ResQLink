import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { ShieldCheck, Heart, Users, ArrowRight } from 'lucide-react';

export default function SuccessPage() {
  const { navigateTo, user } = useAuth();

  return (
    <div className="animate-fade-in" style={{
      maxWidth: 540,
      margin: '60px auto 80px',
      padding: '0 20px'
    }}>
      <div className="glass-card" style={{
        padding: '50px 36px',
        textAlign: 'center',
        border: '1px solid var(--border)',
        borderRadius: 24,
        boxShadow: '0 20px 40px -15px rgba(15, 23, 42, 0.08)'
      }}>
        {/* Account Verified Green Badge */}
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 28, background: 'var(--teal-soft)', padding: '6px 14px', borderRadius: 20, border: '1px solid var(--border-teal)' }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--teal)', display: 'inline-block' }}></span>
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--teal-text)' }}>Account Verified</span>
        </div>

        {/* Central Shield Graphic Icon Cluster */}
        <div style={{ position: 'relative', width: 140, height: 140, margin: '0 auto 28px' }}>
          <div style={{
            width: 140,
            height: 140,
            borderRadius: '50%',
            background: 'radial-gradient(circle, var(--red-soft) 0%, var(--red-soft) 60%, transparent 80%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <div style={{
              width: 80,
              height: 80,
              borderRadius: 20,
              background: 'linear-gradient(135deg, var(--red) 0%, var(--red-hover) 100%)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 12px 24px -6px rgba(220, 38, 38, 0.4)'
            }}>
              <ShieldCheck size={44} />
            </div>
          </div>
        </div>

        <h1 style={{ fontSize: 28, fontWeight: 800, color: 'var(--text)', marginBottom: 12, letterSpacing: '-0.02em' }}>
          Welcome to ResQLink!
        </h1>

        <p style={{ fontSize: 14, color: 'var(--text-2)', lineHeight: 1.6, marginBottom: 32, maxWidth: 400, margin: '0 auto 32px' }}>
          Your account has been successfully created. You are now part of a community that helps people in emergencies.
        </p>

        <button
          onClick={() => navigateTo(user ? 'dashboard' : 'login')}
          className="btn-success"
          style={{ width: '100%', padding: '14px', fontSize: 15 }}
        >
          {user ? 'Continue to Dashboard →' : 'Continue to Login →'}
        </button>
      </div>
    </div>
  );
}