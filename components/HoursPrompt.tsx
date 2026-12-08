'use client';
import { useState } from 'react';
import { Modal } from './Popover';

/** Asked once when a task is marked done, so planned and real hours can be compared later. */
export function HoursPrompt({ name, planned, onSave, onClose }: { name: string; planned: unknown; onSave: (hours: number) => Promise<unknown>; onClose: () => void }) {
  const [hours, setHours] = useState('');
  return (
    <Modal title="How long did it take?" onClose={onClose}>
      <form className="form-stack" onSubmit={async (e) => {
        e.preventDefault();
        const n = Number(hours);
        if (hours.trim() && Number.isFinite(n) && n >= 0) await onSave(n);
        onClose();
      }}>
        <p className="muted">“{name}” is done.{typeof planned === 'number' ? ` It was planned at ${planned} hours.` : ''} Enter the hours it really took.</p>
        <label className="pw-label">Actual hours<input autoFocus type="number" min="0" step="0.25" value={hours} onChange={(e) => setHours(e.target.value)} /></label>
        <div className="row gap"><span className="grow" /><button type="button" className="btn" onClick={onClose}>Skip</button><button className="btn primary">Save hours</button></div>
      </form>
    </Modal>
  );
}
