'use client';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T = unknown>(path: string, method = 'GET', data?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: data === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
    cache: 'no-store',
  });
  const out = await res.json().catch(() => ({}));
  if (res.status === 401 && typeof window !== 'undefined' && !path.startsWith('/auth')) window.location.href = '/signin';
  if (!res.ok) throw new ApiError(res.status, out.error || 'Request failed');
  return out as T;
}

export function toast(message: string) {
  window.dispatchEvent(new CustomEvent('loom-toast', { detail: message }));
}

/** What to say after a task is marked stuck, depending on who was told. */
export function stuckMessage(told: string | null | undefined) {
  return told ? `Marked as stuck. ${told} has been told.` : 'Marked as stuck, but nobody was told: this project has no other owner. Set a project owner on its Overview.';
}

/** Runs a request and shows any error as a toast. */
export async function attempt<T>(p: Promise<T>): Promise<T | undefined> {
  try { return await p; } catch (e) { toast((e as Error).message); return undefined; }
}
