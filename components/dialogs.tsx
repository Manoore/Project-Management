'use client';
import { useEffect, useState } from 'react';
import { Modal } from './Popover';

// In-app replacements for window.prompt and window.confirm, styled like the rest of PlanAscend.

type Req =
  | { kind: 'prompt'; title: string; label: string; value: string; options?: string[]; action: string; resolve: (v: string | null) => void }
  | { kind: 'confirm'; title: string; message: string; action: string; danger: boolean; resolve: (v: boolean) => void };

let push: ((r: Req) => void) | null = null;

/** Asks for one line of text, or a pick from `options` when given. Resolves to the trimmed text, or null when cancelled. */
export function askText(opts: { title: string; label: string; value?: string; options?: string[]; action?: string }): Promise<string | null> {
  return new Promise((resolve) => {
    if (!push) { resolve(null); return; }
    push({ kind: 'prompt', title: opts.title, label: opts.label, value: opts.value ?? opts.options?.[0] ?? '', options: opts.options, action: opts.action ?? 'Create', resolve });
  });
}

/** Asks the person to confirm an action. Destructive actions get a red button. */
export function askConfirm(opts: { title: string; message: string; action?: string; danger?: boolean }): Promise<boolean> {
  return new Promise((resolve) => {
    if (!push) { resolve(false); return; }
    push({ kind: 'confirm', title: opts.title, message: opts.message, action: opts.action ?? 'Delete', danger: opts.danger ?? true, resolve });
  });
}

export function DialogHost() {
  const [req, setReq] = useState<Req | null>(null);
  const [value, setValue] = useState('');
  useEffect(() => {
    push = (r) => { setReq(r); if (r.kind === 'prompt') setValue(r.value); };
    return () => { push = null; };
  }, []);
  if (!req) return null;
  const close = (ok: boolean) => {
    if (req.kind === 'prompt') req.resolve(ok && value.trim() ? value.trim() : null);
    else req.resolve(ok);
    setReq(null);
  };
  return (
    <Modal title={req.title} onClose={() => close(false)}>
      <form className="form-stack dialog-form" onSubmit={(e) => { e.preventDefault(); close(true); }}>
        {req.kind === 'prompt' ? (
          <label className="pw-label">{req.label}
            {req.options ? (
              <select autoFocus value={value} onChange={(e) => setValue(e.target.value)}>{req.options.map((o) => <option key={o} value={o}>{o}</option>)}</select>
            ) : <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} onFocus={(e) => e.currentTarget.select()} maxLength={80} />}
          </label>
        ) : <p className="dialog-message">{req.message}</p>}
        <div className="row gap">
          <span className="grow" />
          <button type="button" className="btn" onClick={() => close(false)}>Cancel</button>
          <button className={`btn ${req.kind === 'confirm' && req.danger ? 'danger-solid' : 'primary'}`} autoFocus={req.kind === 'confirm'}
            disabled={req.kind === 'prompt' && !value.trim()}>{req.action}</button>
        </div>
      </form>
    </Modal>
  );
}
