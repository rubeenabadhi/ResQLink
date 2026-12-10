import React, { useState, useRef, useEffect } from 'react';
import { Eye, EyeOff, AlertCircle, CheckCircle, Info, ChevronDown, CheckSquare, Square } from 'lucide-react';

export function GoogleButton({ onClick, text = "Continue with Google", disabled = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="btn-google"
    >
      <svg width="18" height="18" viewBox="0 0 24 24">
        <path
          fill="#4285F4"
          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z"
        />
        <path
          fill="#FBBC05"
          d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
        />
      </svg>
      <span>{text}</span>
    </button>
  );
}

export function AlertBanner({ type = 'error', message, title }) {
  if (!message) return null;

  const styles = {
    error: {
      bg: 'var(--red-soft)',
      border: 'var(--border-red)',
      text: 'var(--red-text)',
      icon: <AlertCircle size={18} color="var(--red-text)" />
    },
    success: {
      bg: 'var(--teal-soft)',
      border: 'var(--border-teal)',
      text: 'var(--teal-text)',
      icon: <CheckCircle size={18} color="var(--teal-text)" />
    },
    info: {
      bg: 'var(--royal-soft)',
      border: 'var(--border-primary)',
      text: 'var(--royal-text)',
      icon: <Info size={18} color="var(--royal-text)" />
    }
  }[type] || styles.error;

  return (
    <div style={{
      backgroundColor: styles.bg,
      borderColor: styles.border,
      borderWidth: 1,
      borderStyle: 'solid',
      color: styles.text,
      padding: '12px 16px',
      borderRadius: 10,
      display: 'flex',
      alignItems: 'flex-start',
      gap: 12,
      marginBottom: 16,
      fontSize: 13
    }}>
      <div style={{ marginTop: 1, flexShrink: 0 }}>{styles.icon}</div>
      <div>
        {title && <div style={{ fontWeight: 700, marginBottom: 2 }}>{title}</div>}
        <div>{message}</div>
      </div>
    </div>
  );
}

export function InputField({ label, type = "text", value, onChange, placeholder, required = false, error, helperText, icon: Icon, ...props }) {
  const [showPassword, setShowPassword] = useState(false);
  const isPassword = type === "password";
  const inputType = isPassword ? (showPassword ? "text" : "password") : type;

  return (
    <div style={{ marginBottom: 16 }}>
      {label && (
        <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text)', marginBottom: 6 }}>
          {label} {required && <span style={{ color: 'var(--red-text)' }}>*</span>}
        </label>
      )}
      <div style={{ position: 'relative' }}>
        {Icon && (
          <div style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }}>
            <Icon size={17} />
          </div>
        )}
        <input
          type={inputType}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          className="input-field"
          style={{
            paddingLeft: Icon ? 38 : 14,
            paddingRight: isPassword ? 38 : 14,
            borderColor: error ? 'var(--border-critical)' : undefined,
            boxShadow: error ? '0 0 0 3px var(--red-soft)' : undefined
          }}
          aria-invalid={error ? 'true' : undefined}
          {...props}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShowPassword(!showPassword)}
            style={{
              position: 'absolute',
              right: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--text-3)'
            }}
          >
            {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        )}
      </div>
      {error && (
        <div role="alert" style={{ fontSize: 12, color: 'var(--red-text)', marginTop: 5, display: 'flex', alignItems: 'flex-start', gap: 5 }}>
          <AlertCircle size={13} style={{ marginTop: 1, flexShrink: 0 }} /> <span>{error}</span>
        </div>
      )}
      {helperText && !error && <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 4 }}>{helperText}</div>}
    </div>
  );
}


// Small box shown at the top of a form when fields have errors ("Please fix 2 highlighted fields")
export function ErrorSummary({ count = 0, message = '', title = 'Please fix the highlighted fields' }) {
  if (!count && !message) return null;
  return (
    <div role="alert" style={{
      background: 'var(--red-soft)', border: '1px solid var(--border-red)', color: 'var(--red-text)',
      borderRadius: 10, padding: '10px 14px', marginBottom: 16, fontSize: 13, display: 'flex', gap: 10, alignItems: 'flex-start'
    }}>
      <AlertCircle size={17} style={{ marginTop: 1, flexShrink: 0 }} />
      <div>
        {/* Reviewer feedback: show the plain message, not "(N errors)" */}
        <div style={{ fontWeight: 700 }}>{title}</div>
        {message && <div style={{ marginTop: 2 }}>{message}</div>}
      </div>
    </div>
  );
}


// Dropdown with checkboxes, for a field where more than one option can apply at once
// (e.g. a volunteer who can be reached by more than one vehicle). Stored as a single
// "A, B, C" string, same convention as a comma-joined field, so the backend needs no change.
export function MultiSelectDropdown({ label, options, value, onChange, placeholder = 'Select...', required, error }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);
  const selected = value ? value.split(', ').filter(Boolean) : [];

  // Close the panel on an outside click, same as any ordinary dropdown
  useEffect(() => {
    function handleOutsideClick(e) {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const toggleOption = (option) => {
    const next = selected.includes(option) ? selected.filter((s) => s !== option) : [...selected, option];
    onChange(next.join(', '));
  };

  return (
    <div ref={boxRef} style={{ position: 'relative' }}>
      {label && (
        <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>
          {label} {required && <span style={{ color: 'var(--red-text)' }}>*</span>}
        </label>
      )}
      <button
        type="button"
        className="input-field"
        onClick={() => setOpen((o) => !o)}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%',
          textAlign: 'left', cursor: 'pointer', color: selected.length ? 'var(--text)' : 'var(--text-2)'
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {selected.length ? selected.join(', ') : placeholder}
        </span>
        <ChevronDown size={16} style={{ flexShrink: 0, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
      </button>

      {open && (
        <div style={{
          position: 'absolute', zIndex: 30, top: 'calc(100% + 4px)', left: 0, right: 0,
          background: 'var(--surface)', border: '1px solid var(--border-input)', borderRadius: 8,
          boxShadow: '0 8px 24px rgba(0,0,0,0.15)', maxHeight: 220, overflowY: 'auto', padding: 6
        }}>
          {options.map((option) => {
            const isSelected = selected.includes(option);
            return (
              <div
                key={option}
                role="checkbox"
                aria-checked={isSelected}
                tabIndex={0}
                onClick={() => toggleOption(option)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleOption(option); } }}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 6,
                  cursor: 'pointer', fontSize: 13, color: 'var(--text)',
                  background: isSelected ? 'var(--surface-3)' : 'transparent'
                }}
              >
                {isSelected ? <CheckSquare size={16} style={{ color: 'var(--royal)', flexShrink: 0 }} /> : <Square size={16} style={{ color: 'var(--text-2)', flexShrink: 0 }} />}
                <span>{option}</span>
              </div>
            );
          })}
        </div>
      )}
      {error && <div role="alert" style={{ fontSize: 12, color: 'var(--red-text)', marginTop: 6 }}>{error}</div>}
    </div>
  );
}