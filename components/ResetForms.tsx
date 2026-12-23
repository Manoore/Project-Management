'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from './api';
import { Logo } from './Icon';
import { PasswordInput } from './PasswordInput';

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="center-screen">
      <div className="auth-card">
        <div className="brand"><Logo size={34} /><span>PlanAscend</span></div>
        <h1>{title}</h1>
        {children}
      </div>
    </div>
  );
}

export function ForgotForm() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const [error, setError] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState('busy'); setError('');
    try { await api('/auth/forgot', 'POST', { email }); setState('sent'); }
    catch (err) { setError((err as Error).message); setState('idle'); }
  };
  return (
    <Card title="Reset your password">
      {state === 'sent' ? (
        <p>If an account uses <strong>{email}</strong>, we&apos;ve emailed it a reset link. The link works once and expires in 2 hours.</p>
      ) : (
        <form className="form-stack-auth" onSubmit={submit}>
          <p className="muted">Enter your email and we&apos;ll send you a link to set a new password.</p>
          <label>Email<input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="btn primary wide" disabled={state === 'busy'}>{state === 'busy' ? 'Sending…' : 'Send reset link'}</button>
        </form>
      )}
      <p className="muted small center"><Link href="/signin">Back to sign in</Link></p>
    </Card>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) { setError("The two passwords don't match"); return; }
    setBusy(true); setError('');
    try { await api('/auth/reset', 'POST', { token, password }); window.location.href = '/'; }
    catch (err) { setError((err as Error).message); setBusy(false); }
  };
  if (!token) return <Card title="Reset link incomplete"><p>Open the full link from your email, or <Link href="/forgot">ask for a new one</Link>.</p></Card>;
  return (
    <Card title="Choose a new password">
      <form className="form-stack-auth" onSubmit={submit}>
        <PasswordInput label="New password" value={password} onChange={setPassword} minLength={8} autoComplete="new-password" />
        <PasswordInput label="Confirm new password" value={confirm} onChange={setConfirm} minLength={8} autoComplete="new-password" />
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn primary wide" disabled={busy}>{busy ? 'Saving…' : 'Save and sign in'}</button>
      </form>
    </Card>
  );
}
