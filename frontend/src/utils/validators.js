// Field rules used by every form. They MIRROR the backend rules (backend/accounts/validators.py),
// so the user sees the error instantly; the backend still re-checks everything.
// Each function returns '' when the value is fine, otherwise the message to show under the field.

// Letters from any language incl. Malayalam (\p{L} letters, \p{M} combining vowel signs), then . ' - separators
const NAME_RE = /^\p{L}[\p{L}\p{M}]*(?:[ .'-]\p{L}[\p{L}\p{M}]*)*\.?$/u;

const clean = (v) => (v || '').replace(/\s+/g, ' ').trim();

// Person name: letters only, minimum length configurable (default 2)
export function validateName(value, label = 'Name', { required = true, min = 2 } = {}) {
  const v = clean(value);
  if (!v) return required ? `${label} is required.` : '';
  if (v.length < min) return `${label} must be at least ${min} letter${min > 1 ? 's' : ''}.`;
  if (v.length > 50 || !NAME_RE.test(v)) return `${label} can contain only letters, spaces, . ' and -.`;
  return '';
}

// City / district / state: letters only, at least 3 characters
export const validatePlace = (value, label = 'This field', { required = true } = {}) =>
  validateName(value, label, { required, min: 3 });

export function validateUsername(value) {
  const v = (value || '').trim();
  if (!v) return 'Username is required.';
  if (!/^[A-Za-z0-9_.]{4,30}$/.test(v)) return 'Username must be 4-30 characters: letters, numbers, _ or . only.';
  return '';
}

export function validateEmail(value) {
  const v = (value || '').trim();
  if (!v) return 'Email address is required.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) || v.length > 254) return 'Enter a valid email address (e.g. name@example.com).';
  return '';
}

// Indian mobile: exactly 10 digits, first digit 6-9. A leading +91 / 91 / 0, spaces and dashes are ignored.
export function normalizePhone(value) {
  return (value || '').replace(/[\s-]/g, '').replace(/^(\+91|91|0)(?=\d{10}$)/, '');
}
export function validatePhone(value, label = 'Phone number', { required = true } = {}) {
  const raw = (value || '').trim();
  if (!raw) return required ? `${label} is required.` : '';
  if (!/^[6-9]\d{9}$/.test(normalizePhone(raw))) return `${label} must be a valid 10-digit mobile number.`;
  return '';
}

export function validateAddress(value, label = 'Address', { required = false, min = 3 } = {}) {
  const v = clean(value);
  if (!v) return required ? `${label} is required.` : '';
  if (v.length < min) return `${label} must be at least ${min} characters.`;
  if (v.length > 300) return `${label} is too long (max 300 characters).`;
  return '';
}

export function validatePincode(value, { required = false } = {}) {
  const v = (value || '').trim();
  if (!v) return required ? 'PIN code is required.' : '';
  if (!/^[1-9]\d{5}$/.test(v)) return 'PIN code must be a valid 6-digit number.';
  return '';
}

export function validateDob(value) {
  if (!value) return '';                                   // optional field
  const d = new Date(value);
  if (isNaN(d) || d.getFullYear() < 1900) return 'Enter a valid date of birth.';
  if (d > new Date()) return 'Date of birth cannot be in the future.';
  return '';
}

// Password checklist (also drives the tick list in the Change Password dialog)
export const PASSWORD_RULES = [
  { key: 'len', label: 'At least 8 characters', test: (p) => p.length >= 8 },
  { key: 'upper', label: 'One uppercase letter', test: (p) => /[A-Z]/.test(p) },
  { key: 'lower', label: 'One lowercase letter', test: (p) => /[a-z]/.test(p) },
  { key: 'num', label: 'One number', test: (p) => /\d/.test(p) },
  { key: 'sym', label: 'One special character', test: (p) => /[^A-Za-z0-9]/.test(p) },
];
export function validatePassword(value, label = 'Password') {
  const v = value || '';
  if (!v) return `${label} is required.`;
  const missing = PASSWORD_RULES.filter((r) => !r.test(v)).map((r) => r.label.replace('At least ', '').replace('One ', 'one ').toLowerCase());
  return missing.length ? `${label} needs ${missing.join(', ')}.` : '';
}
export const validateConfirm = (confirm, password) => {
  if (!confirm) return 'Please confirm your password.';
  return confirm === password ? '' : 'Passwords do not match.';
};

export function validateRequired(value, label = 'This field') {
  return (value || '').toString().trim() ? '' : `${label} is required.`;
}

export function validateOtp(value) {
  return /^\d{6}$/.test((value || '').trim()) ? '' : 'Enter the 6-digit code.';
}

// Keep only characters a phone field may contain while the user types
export const sanitizePhone = (v) => (v || '').replace(/[^\d+\s-]/g, '').slice(0, 16);