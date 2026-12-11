'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from './api';
import { Logo } from './Icon';
import { PasswordInput } from './PasswordInput';

export function AuthForm({ mode }: { mode: 'signin' | 'signup' }) {
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await api(`/auth/${mode}`, 'POST', form);
      // New people start on My projects; returning people go to My week.
      window.location.href = mode === 'signup' ? '/projects' : '/';
    } catch (err) { setError((err as Error).message); setBusy(false); }
  };
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  return (
    <div className="auth-page">
      <div className="auth-art" aria-hidden="true">
        <div className="art-board">
          {['#1f9d6b', '#f2a93b', '#e0505b', '#3b7ddd', '#1f9d6b', '#8a63d2'].map((c, i) => (
            <div key={i} className="art-row"><span className="art-name" style={{ width: `${50 + ((i * 17) % 40)}%` }} /><span className="art-pill" style={{ background: c }} /></div>
          ))}
        </div>
        <h2>Plan it, track it, ship it.</h2>
        <p>Boards, timelines and dashboards that keep the whole team in step.</p>
      </div>
      <form className="auth-card" onSubmit={submit}>
        <div className="brand"><Logo size={34} /><span>Loomwork</span></div>
        <h1>{mode === 'signin' ? 'Welcome back' : 'Create your account'}</h1>
        {mode === 'signin' && <p className="muted small">Had an account on the previous site? Sign in with the same email and password.</p>}
        {mode === 'signup' && <label>Full name<input required value={form.name} onChange={set('name')} autoComplete="name" /></label>}
        <label>Email<input required type="email" value={form.email} onChange={set('email')} autoComplete="email" /></label>
        <PasswordInput value={form.password} onChange={(password) => setForm({ ...form, password })} minLength={mode === 'signup' ? 8 : undefined} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} />
        {mode === 'signin' && <Link href="/forgot" className="small forgot-link">Forgot password?</Link>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn primary wide" disabled={busy}>{busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}</button>
        <p className="muted small center">
          {mode === 'signin' ? <>New here? <Link href="/signup">Create an account</Link></> : <>Already have an account? <Link href="/signin">Sign in</Link></>}
        </p>
      </form>
    </div>
  );
}
