'use client';
import { useState } from 'react';
import { api, toast } from './api';
import { Modal } from './Popover';
import { PasswordInput } from './PasswordInput';
import { useApp } from './Shell';
import { EMAIL_PREFS, type EmailPref } from '@/lib/types';

export function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) { setError("The two new passwords don't match"); return; }
    setBusy(true); setError('');
    try { await api('/auth/password', 'POST', { current, password }); toast('Password changed. Other devices were signed out.'); onClose(); }
    catch (err) { setError((err as Error).message); setBusy(false); }
  };
  return (
    <Modal title="Change password" onClose={onClose}>
      <form className="form-stack-auth" onSubmit={submit}>
        <PasswordInput label="Current password" value={current} onChange={setCurrent} autoComplete="current-password" />
        <PasswordInput label="New password" value={password} onChange={setPassword} minLength={8} autoComplete="new-password" />
        <PasswordInput label="Confirm new password" value={confirm} onChange={setConfirm} minLength={8} autoComplete="new-password" />
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
      </form>
    </Modal>
  );
}

/** Enter the server's admin setup code to make this account an admin. */
export function ClaimAdminDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await api('/auth/claim-admin', 'POST', { code }); toast('You are now an admin'); onClose(); onDone(); }
    catch (err) { setError((err as Error).message); setBusy(false); }
  };
  return (
    <Modal title="Become admin" onClose={onClose}>
      <form className="form-stack-auth" onSubmit={submit}>
        <p className="muted small">Enter the admin setup code that was set on the server as ADMIN_SETUP_CODE.</p>
        <PasswordInput label="Admin setup code" value={code} onChange={setCode} autoComplete="off" />
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy || !code}>{busy ? 'Checking…' : 'Become admin'}</button>
      </form>
    </Modal>
  );
}

/** How this person gets notifications by email: right away, a daily summary, off, or the company default. */
export function EmailPrefDialog({ onClose }: { onClose: () => void }) {
  const { user, emailDefault = 'off', mail, reload } = useApp();
  const [pref, setPref] = useState<EmailPref | ''>(user.email_pref ?? '');
  const [busy, setBusy] = useState(false);
  const label = (id: EmailPref) => EMAIL_PREFS.find((p) => p.id === id)?.label ?? id;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try { await api('/me', 'PATCH', { email_pref: pref || null }); toast('Email choice saved'); reload(); onClose(); }
    catch (err) { toast((err as Error).message); setBusy(false); }
  };
  return (
    <Modal title="Email notifications" onClose={onClose}>
      <form className="form-stack-auth" onSubmit={submit}>
        <p className="muted small">Everything in your Notifications list can also come to {user.email}.</p>
        {!mail && <p className="muted small">Emails aren&apos;t set up on this site yet, so nothing is sent until an admin turns them on.</p>}
        <fieldset className="radio-list" aria-label="Email notifications">
          <label><input type="radio" name="email-pref" checked={pref === ''} onChange={() => setPref('')} />Company default ({label(emailDefault).toLowerCase()})</label>
          {EMAIL_PREFS.map((p) => (
            <label key={p.id}><input type="radio" name="email-pref" checked={pref === p.id} onChange={() => setPref(p.id)} />{p.label}</label>
          ))}
        </fieldset>
        <p className="muted small">The daily summary arrives each morning at 8 AM Eastern.</p>
        <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Modal>
  );
}
