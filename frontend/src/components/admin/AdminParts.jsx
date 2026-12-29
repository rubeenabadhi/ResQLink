import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Inbox, RefreshCw, X, XCircle } from 'lucide-react';
import { STATUS_STYLE, SEVERITY_STYLE, chip } from '../RequestParts.jsx';

// Small pieces shared by every admin page: labels, stat cards, charts (hand-drawn SVG, no chart library),
// pagination and the toast. Nothing here talks to the server.
export const fmtDate = (iso) => (iso
  ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

// "just now", "5 min ago", "3 h ago", "2 d ago", else the date
export function timeAgo(iso) {
  if (!iso) return 'Never';
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 1440) return `${Math.floor(mins / 60)} h ago`;
  if (mins < 10080) return `${Math.floor(mins / 1440)} d ago`;
  return fmtDate(iso);
}

export const num = (n) => Number(n || 0).toLocaleString('en-IN');

const ROLE_STYLE = {
  CITIZEN: { bg: 'var(--royal-soft)', color: 'var(--royal-text)', border: 'var(--border-primary)' },
  VOLUNTEER: { bg: 'var(--teal-soft)', color: 'var(--teal-text)', border: 'var(--border-teal)' },
  ADMIN: { bg: 'var(--violet-soft)', color: 'var(--violet)', border: 'var(--border-violet)' },
};
export const RoleChip = ({ role, label }) => (
  <span style={chip(ROLE_STYLE[role] || ROLE_STYLE.CITIZEN)}>{label || role}</span>
);

// Account state shown next to a user: Blocked > Pending approval (volunteers) > Active
export function accountState(u) {
  if (!u.is_active) return { key: 'blocked', label: 'Blocked', style: SEVERITY_STYLE.CRITICAL };
  if (u.role === 'VOLUNTEER' && !u.is_verified) return { key: 'pending', label: 'Pending approval', style: STATUS_STYLE.DEFAULT };
  return { key: 'active', label: 'Active', style: STATUS_STYLE.RESOLVED };
}
export const AccountChip = ({ user }) => {
  const s = accountState(user);
  return <span style={chip(s.style)}>{s.label}</span>;
};

export const StatusChip = ({ status }) => (
  <span style={chip(STATUS_STYLE[status] || STATUS_STYLE.DEFAULT)}>{String(status || '').replace(/_/g, ' ')}</span>
);
export const SeverityChip = ({ severity }) => (
  <span style={chip(SEVERITY_STYLE[severity] || SEVERITY_STYLE.LOW)}>{severity}</span>
);
// Left-edge colour of a table row by priority (the coloured bar in the design)
export const severityEdge = (severity) => ({
  CRITICAL: 'var(--red)', HIGH: 'var(--red)', MEDIUM: 'var(--amber)', LOW: 'var(--teal)',
}[severity] || 'var(--border)');

// Round initials (admins see other people's names, never their private photos here)
export function Initials({ name, size = 36, ring }) {
  const parts = String(name || '?').trim().split(/\s+/);
  const text = ((parts[0]?.[0] || '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  return (
    <div aria-hidden="true" style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0, background: 'var(--navy)', color: '#fff',
      display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: Math.round(size * 0.36),
      border: ring ? '3px solid var(--teal)' : 'none',
    }}>{text}</div>
  );
}

// White card with an optional title row (title on the left, small action on the right)
export function AdminCard({ title, hint, action, children, style }) {
  return (
    <section style={{
      background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14,
      boxShadow: 'var(--shadow-sm)', padding: 20, minWidth: 0, ...style,
    }}>
      {(title || action) && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
          <div>
            <h2 style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', margin: 0 }}>{title}</h2>
            {hint && <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>{hint}</div>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

// Headline number card. tone: blue | orange | red | green. `soon` greys it out for features that are not built yet.
const TONES = {
  blue: { c: 'var(--royal-text)', soft: 'var(--royal-soft)', b: 'var(--border-primary)', bar: 'var(--royal)' },
  orange: { c: 'var(--amber-text)', soft: 'var(--amber-soft)', b: 'var(--border-amber)', bar: 'var(--amber)' },
  red: { c: 'var(--red-text)', soft: 'var(--red-soft)', b: 'var(--border-red)', bar: 'var(--red)' },
  green: { c: 'var(--green-text)', soft: 'var(--green-soft)', b: 'var(--border-green)', bar: 'var(--green)' },
};
export function AdminStat({ tone = 'blue', icon, label, value, hint, tag, soon = false, onClick }) {
  const t = TONES[tone];
  const Wrapper = onClick ? 'button' : 'div';
  return (
    <Wrapper type={onClick ? 'button' : undefined} onClick={onClick} aria-disabled={soon || undefined} style={{
      textAlign: 'left', font: 'inherit', cursor: onClick ? 'pointer' : 'default', display: 'block', width: '100%',
      background: soon ? 'var(--surface-2)' : 'var(--surface)', border: `1px solid ${soon ? 'var(--border)' : t.b}`,
      borderTop: `3px solid ${soon ? 'var(--border)' : t.bar}`, borderRadius: 12, padding: '14px 16px',
      boxShadow: 'var(--shadow-sm)', opacity: soon ? 0.6 : 1, boxSizing: 'border-box',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, color: soon ? 'var(--text-3)' : t.c }}>
        <span style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: '.04em', textTransform: 'uppercase' }}>{label}</span>
        {tag ? <span style={{ fontSize: 10, fontWeight: 800, padding: '2px 8px', borderRadius: 999, background: t.soft, border: `1px solid ${t.b}` }}>{tag}</span> : icon}
      </div>
      <div style={{ fontSize: 28, fontWeight: 800, color: soon ? 'var(--text-3)' : 'var(--text)', margin: '6px 0 2px' }}>{soon ? '—' : value}</div>
      <div style={{ fontSize: 11.5, color: 'var(--text-3)' }}>{soon ? 'Coming soon' : hint}</div>
    </Wrapper>
  );
}

export const LinkButton = ({ onClick, children }) => (
  <button type="button" onClick={onClick}
    style={{ background: 'none', border: 'none', color: 'var(--royal-text)', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
    {children}
  </button>
);

export const EmptyState = ({ text, icon: Icon = Inbox }) => (
  <div style={{ textAlign: 'center', padding: '28px 12px', color: 'var(--text-3)', fontSize: 13 }}>
    <Icon size={26} style={{ marginBottom: 8, opacity: 0.7 }} />
    <div>{text}</div>
  </div>
);

export const LoadingBlock = ({ text = 'Loading…' }) => (
  <div role="status" style={{ padding: '60px 0', textAlign: 'center', color: 'var(--text-3)', fontSize: 14 }}>
    <RefreshCw size={22} className="spin" style={{ marginBottom: 8 }} />
    <div>{text}</div>
  </div>
);

export const ErrorBlock = ({ message, onRetry }) => (
  <div role="alert" style={{
    background: 'var(--red-soft)', border: '1px solid var(--border-red)', color: 'var(--red-text)',
    borderRadius: 12, padding: '16px 18px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
  }}>
    <AlertTriangle size={18} />
    <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>{message}</span>
    {onRetry && <button type="button" className="btn-outline" onClick={() => onRetry()}>Try again</button>}
  </div>
);

// Pill-shaped switch between a few options: options = [{ value, label, count? }]
export function Segmented({ options, value, onChange, label }) {
  return (
    <div role="tablist" aria-label={label} style={{ display: 'inline-flex', flexWrap: 'nowrap', gap: 2, padding: 3, borderRadius: 10, background: 'var(--surface-3)', border: '1px solid var(--border)' }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="tab" aria-selected={on} onClick={() => onChange(o.value)}
            style={{
              border: 'none', cursor: 'pointer', padding: '6px 12px', borderRadius: 8, fontSize: 12.5, fontWeight: 700, whiteSpace: 'nowrap',
              background: on ? 'var(--surface)' : 'transparent', color: on ? 'var(--royal-text)' : 'var(--text-2)',
              boxShadow: on ? 'var(--shadow-sm)' : 'none',
            }}>
            {o.label}{o.count !== undefined && <span style={{ marginLeft: 6, opacity: 0.75 }}>{num(o.count)}</span>}
          </button>
        );
      })}
    </div>
  );
}

// Page numbers with "…" gaps: 1 … 4 [5] 6 … 20
function pageList(page, pages) {
  const set = new Set([1, pages, page - 1, page, page + 1]);
  const list = [...set].filter((p) => p >= 1 && p <= pages).sort((a, b) => a - b);
  return list.flatMap((p, i) => (i && p - list[i - 1] > 1 ? ['gap' + p, p] : [p]));
}
export function Pager({ page, pages, onPage }) {
  return (
    <nav aria-label="Pagination" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      <button type="button" className="btn-outline" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft size={15} /></button>
      {pageList(page, pages).map((p) => (typeof p === 'string'
        ? <span key={p} style={{ padding: '0 4px', color: 'var(--text-3)' }}>…</span>
        : (
          <button key={p} type="button" onClick={() => onPage(p)} aria-current={p === page ? 'page' : undefined}
            style={{
              minWidth: 32, height: 32, borderRadius: 8, fontWeight: 700, fontSize: 13, cursor: 'pointer',
              border: `1px solid ${p === page ? 'var(--navy)' : 'var(--border)'}`,
              background: p === page ? 'var(--navy)' : 'var(--surface)', color: p === page ? '#fff' : 'var(--text-2)',
            }}>{p}</button>
        )))}
      <button type="button" className="btn-outline" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight size={15} /></button>
    </nav>
  );
}

// Reusable pagination footer for every Admin list page: shows range ("Showing 1 to 10 of 42"),
// optional "Rows per page" selector, and the shared <Pager /> buttons.
export function PaginationBar({
  page = 1,
  pages = 1,
  count = 0,
  pageSize = 10,
  onPage,
  onPageSize,
  sizes = [10, 25, 50],
  label = 'items',
}) {
  if (!count) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, count);
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 16px', borderTop: '1px solid var(--border)' }}>
      <span style={{ fontSize: 13, color: 'var(--text-2)' }}>
        Showing {num(from)} to {num(to)} of {num(count)} {label}
      </span>
      {onPageSize && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--text-2)' }}>
          Rows per page
          <select className="input-field" value={pageSize} onChange={(e) => onPageSize(Number(e.target.value))} style={{ padding: '4px 8px', width: 'auto' }}>
            {sizes.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      )}
      <Pager page={page} pages={pages} onPage={onPage} />
    </div>
  );
}

// Green "Status Updated" box in the top-right corner; disappears by itself
// Maps a toast "tone" to its icon + colour tokens. Defaults to 'success' so every
// existing <Toast title message onClose /> call site (which never passed a tone)
// keeps rendering exactly as it did before this was added.
const TOAST_TONES = {
  success: { Icon: CheckCircle2, color: 'var(--green)', border: 'var(--border-green)' },
  warning: { Icon: AlertTriangle, color: 'var(--amber)', border: 'var(--border-amber)' },
  error: { Icon: XCircle, color: 'var(--red)', border: 'var(--border-red)' },
};

export function Toast({ title, message, tone = 'success', onClose }) {
  useEffect(() => { const t = setTimeout(onClose, 4500); return () => clearTimeout(t); }, [onClose]);
  const { Icon, color, border } = TOAST_TONES[tone] || TOAST_TONES.success;
  return createPortal(
    <div role="status" style={{
      position: 'fixed', top: 18, right: 18, zIndex: 1300, display: 'flex', gap: 10, alignItems: 'flex-start', maxWidth: 340,
      background: 'var(--surface)', border: `1px solid ${border}`, borderLeft: `4px solid ${color}`,
      borderRadius: 10, padding: '12px 14px', boxShadow: 'var(--shadow-lg)',
    }}>
      <Icon size={18} style={{ color, marginTop: 1 }} />
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 800, fontSize: 13.5, color: 'var(--text)' }}>{title}</div>
        <div style={{ fontSize: 12.5, color: 'var(--text-2)' }}>{message}</div>
      </div>
      <button type="button" onClick={onClose} aria-label="Dismiss" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-3)' }}><X size={15} /></button>
    </div>,
    document.body
  );
}

// Round the top of the chart up to a "nice" number so the grid lines are tidy
const niceMax = (n) => {
  if (n <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(n));
  return Math.ceil(n / pow) * pow;
};
const bucketLabel = (iso, range) => {
  const d = new Date(`${iso}T00:00:00`);
  return range === 'monthly'
    ? d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })
    : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
};

// Two lines: reports received (blue) and reports resolved (teal, filled).
// data = [{ date, received, resolved }], range = 'daily' | 'weekly' | 'monthly'
export function TrendChart({ data, range = 'daily' }) {
  const W = 640; const H = 240; const L = 34; const R = 12; const T = 14; const B = 30;
  const max = niceMax(Math.max(0, ...data.flatMap((d) => [d.received, d.resolved])));
  const plotW = W - L - R; const plotH = H - T - B;
  const x = (i) => L + (data.length === 1 ? plotW / 2 : (plotW * i) / (data.length - 1));
  const y = (v) => T + plotH - (v / max) * plotH;
  const line = (key) => data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(d[key]).toFixed(1)}`).join(' ');
  const empty = data.every((d) => d.received === 0 && d.resolved === 0);
  const step = data.length > 8 ? 2 : 1;
  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Reports received and resolved" style={{ width: '100%', height: 'auto', display: 'block' }}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={L} x2={W - R} y1={y(max * f)} y2={y(max * f)} stroke="var(--border)" strokeDasharray={f ? '4 4' : '0'} />
            <text x={L - 6} y={y(max * f) + 4} textAnchor="end" fontSize="11" fill="var(--text-3)">{Math.round(max * f)}</text>
          </g>
        ))}
        <path d={`${line('resolved')} L${x(data.length - 1)} ${y(0)} L${x(0)} ${y(0)} Z`} fill="var(--teal)" opacity="0.14" />
        <path d={line('resolved')} fill="none" stroke="var(--teal)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        <path d={line('received')} fill="none" stroke="var(--royal)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {data.map((d, i) => (
          <g key={d.date}>
            <circle cx={x(i)} cy={y(d.received)} r="3.5" fill="var(--royal)"><title>{`${bucketLabel(d.date, range)}: ${d.received} received, ${d.resolved} resolved`}</title></circle>
            <circle cx={x(i)} cy={y(d.resolved)} r="3" fill="var(--teal)" />
            {i % step === 0 && <text x={x(i)} y={H - 10} textAnchor="middle" fontSize="10.5" fill="var(--text-3)">{bucketLabel(d.date, range)}</text>}
          </g>
        ))}
      </svg>
      {empty && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-3)', fontSize: 13, fontWeight: 600 }}>
          No reports in this period
        </div>
      )}
    </div>
  );
}

// Colours that stay visible in both the light and the dark theme
const DONUT_COLORS = ['var(--royal)', 'var(--teal)', 'var(--amber)', 'var(--violet)', 'var(--red)', 'var(--text-3)'];

// Ring chart + legend. items = [{ name, count }]; the biggest 5 get their own slice, the rest become "Others".
export function Donut({ items, centerLabel = 'CASES' }) {
  const total = items.reduce((s, i) => s + i.count, 0);
  if (!total) return <EmptyState text="No emergency reports yet" />;
  const top = items.slice(0, 5);
  const rest = items.slice(5).reduce((s, i) => s + i.count, 0);
  const slices = rest ? [...top, { name: 'Others', count: rest }] : top;
  const R = 54; const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div style={{ display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' }}>
      <svg viewBox="0 0 140 140" width="150" height="150" role="img" aria-label={`${total} reports by category`}>
        <g transform="rotate(-90 70 70)">
          {slices.map((s, i) => {
            const len = (s.count / total) * C;
            const el = (
              <circle key={s.name} cx="70" cy="70" r={R} fill="none" stroke={DONUT_COLORS[i]} strokeWidth="18"
                strokeDasharray={`${Math.max(len - 1.5, 0)} ${C}`} strokeDashoffset={-offset}><title>{`${s.name}: ${s.count}`}</title></circle>
            );
            offset += len;
            return el;
          })}
        </g>
        <text x="70" y="68" textAnchor="middle" fontSize="22" fontWeight="800" fill="var(--text)">{num(total)}</text>
        <text x="70" y="85" textAnchor="middle" fontSize="9" fontWeight="700" letterSpacing="1" fill="var(--text-3)">{centerLabel}</text>
      </svg>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8, flex: '1 1 210px', minWidth: 0 }}>
        {slices.map((s, i) => (
          <li key={s.name} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
            <span style={{ width: 10, height: 10, borderRadius: '50%', background: DONUT_COLORS[i], flexShrink: 0 }} />
            <span style={{ flex: 1, color: 'var(--text)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</span>
            <span style={{ color: 'var(--text-2)', whiteSpace: 'nowrap' }}><b style={{ color: 'var(--text)' }}>{Math.round((s.count / total) * 100)}%</b> ({num(s.count)})</span>
          </li>
        ))}
      </ul>
    </div>
  );
}