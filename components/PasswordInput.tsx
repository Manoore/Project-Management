'use client';
import { useId, useState } from 'react';

/** Password field with a show/hide toggle. */
export function PasswordInput({ value, onChange, autoComplete, minLength, label = 'Password', required = true }: {
  value: string; onChange: (v: string) => void; autoComplete: string; minLength?: number; label?: string; required?: boolean;
}) {
  const [show, setShow] = useState(false);
  const id = useId();
  return (
    <div className="pw-wrap">
      <label htmlFor={id}>{label}</label>
      <span className="pw-field">
        <input id={id} type={show ? 'text' : 'password'} required={required} minLength={minLength} value={value}
          onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} />
        <button type="button" className="pw-toggle" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}>
          {show ? 'Hide' : 'Show'}
        </button>
      </span>
    </div>
  );
}
