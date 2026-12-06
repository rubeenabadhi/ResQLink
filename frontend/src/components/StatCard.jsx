import React from 'react';

// Colour of each card type. Same colours are used on every page, so the meaning is always the same.
const TONES = {
  total:    { color: 'var(--royal-text)', soft: 'var(--royal-soft)', border: 'var(--border-primary)', bar: 'var(--royal)' },   // blue
  active:   { color: 'var(--teal-text)',  soft: 'var(--teal-soft)',  border: 'var(--border-teal)',    bar: 'var(--teal)' },    // teal
  resolved: { color: 'var(--green-text)', soft: 'var(--green-soft)', border: 'var(--border-green)',   bar: 'var(--green)' },   // green
  pending:  { color: 'var(--amber-text)', soft: 'var(--amber-soft)', border: 'var(--border-amber)',   bar: 'var(--amber)' },   // amber
};

// Summary card. When the number is above 0 the border, left bar, number and label take the card's colour.
// When it is 0 the card stays neutral grey, so only cards that need attention stand out.
export default function StatCard({ tone = 'total', icon, label, value, hint }) {
  const t = TONES[tone] || TONES.total;
  const on = Number(value) > 0;
  return (
    <div style={{
      background: on ? t.soft : 'var(--surface)',
      border: `1px solid ${on ? t.border : 'var(--border)'}`,
      borderLeft: `4px solid ${on ? t.bar : 'var(--border)'}`,
      borderRadius: 12, padding: '16px 18px', boxShadow: 'var(--shadow-sm)', transition: 'all .2s ease'
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: on ? t.color : 'var(--text-3)' }}>
        <span style={{ fontSize: 12, fontWeight: 700 }}>{label}</span>{icon}
      </div>
      <div style={{ fontSize: 30, fontWeight: 800, color: on ? t.color : 'var(--text)', margin: '6px 0 2px' }}>{value}</div>
      <div style={{ fontSize: 11, color: on ? t.color : 'var(--text-3)', opacity: on ? 0.85 : 1 }}>{hint}</div>
    </div>
  );
}