import { useState } from 'react';

// Small form helper used by every form:
//  - rules: { fieldName: (value, allValues) => 'error message' | '' }
//  - an error appears under a field after the user leaves it (blur) or after the first submit attempt
//  - errors returned by the backend are shown under the matching field too
export function useFormValidation(initial, rules) {
  const [values, setValues] = useState(initial);
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState({});

  // Run every rule against the current values
  const clientErrors = {};
  Object.keys(rules).forEach((name) => {
    const message = rules[name](values[name], values);
    if (message) clientErrors[name] = message;
  });

  // Decide which errors the user should see right now
  const errors = {};
  Object.keys(rules).forEach((name) => {
    if (serverErrors[name]) errors[name] = serverErrors[name];
    else if ((touched[name] || submitted) && clientErrors[name]) errors[name] = clientErrors[name];
  });

  const setValue = (name, value) => {
    setValues((prev) => ({ ...prev, [name]: value }));
    // Typing in a field clears the message the backend gave for that field
    setServerErrors((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev));
  };

  // Props to spread on an input: value, onChange, onBlur and the error text
  const bind = (name, sanitize) => ({
    value: values[name] ?? '',
    onChange: (e) => setValue(name, sanitize ? sanitize(e.target.value) : e.target.value),
    onBlur: () => setTouched((prev) => ({ ...prev, [name]: true })),
    error: errors[name],
  });

  // Call on submit: marks all fields as checked and says whether the form can be sent
  const validateAll = () => {
    setSubmitted(true);
    setServerErrors({});
    return Object.keys(clientErrors).length === 0;
  };

  // Put the backend's field errors under their fields; anything else is returned for the top box
  const applyServerErrors = (data) => {
    const next = {};
    let general = '';
    if (data && typeof data === 'object') {
      Object.entries(data).forEach(([key, val]) => {
        const text = Array.isArray(val) ? val[0] : typeof val === 'string' ? val : '';
        if (!text) return;
        if (key in rules) next[key] = text;
        else general = general || text;
      });
    }
    setServerErrors(next);
    return general;
  };

  return {
    values, setValue, setValues, bind, errors, validateAll, applyServerErrors,
    errorCount: Object.values(errors).filter(Boolean).length,
    reset: (v = initial) => { setValues(v); setTouched({}); setSubmitted(false); setServerErrors({}); },
  };
}