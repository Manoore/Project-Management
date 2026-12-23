'use client';
import { useEffect, useState } from 'react';

const KEY = 'pa-update-reloads';
/** Seconds to wait before each automatic reload. The later ones cover the minute or two an update takes to install. */
const WAITS = [0, 5, 10, 20, 30];

/** The page asked for a file of an older version, which an update has since replaced. A full reload picks up the new version. */
const isOldVersion = (e: Error) => e.name === 'ChunkLoadError' || /failed to load chunk/i.test(e.message);

/** How long to wait before reloading by itself, or null when it has already tried enough. */
function nextWait(): number | null {
  try {
    const now = Date.now();
    const past = JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as number[];
    const recent = past.filter((t) => now - t < 180_000);
    if (recent.length >= WAITS.length) return null;
    sessionStorage.setItem(KEY, JSON.stringify([...recent, now]));
    return WAITS[recent.length];
  } catch { return null; } // Without storage we can't count, so never risk an endless reload.
}

/** Shown when a page crashes. After an update it reloads by itself; anything else says what went wrong, so it can be reported. */
export function PageError({ error }: { error: Error & { digest?: string } }) {
  const old = isOldVersion(error);
  const [waiting, setWaiting] = useState(old);
  useEffect(() => {
    if (!old) return;
    const wait = nextWait();
    if (wait === null) { setWaiting(false); return; }
    const t = setTimeout(() => window.location.reload(), wait * 1000);
    return () => clearTimeout(t);
  }, [old]);
  return (
    <div className="center-screen" role="alert">
      <div className="auth-card">
        <h1>{old ? 'PlanAscend was just updated' : 'This page hit a problem'}</h1>
        <p>{waiting ? 'Loading the new version. This can take a minute or two.' : old ? 'The new version did not load. Wait a minute, then reload.' : 'Your saved work is safe. Reload to try again. If it keeps happening, send your admin a screenshot of this page.'}</p>
        {!old && <p className="muted small">Details: {error.digest ? `server error ${error.digest}` : error.message.slice(0, 200) || error.name}</p>}
        <button className="btn primary" onClick={() => window.location.reload()}>Reload now</button>
      </div>
    </div>
  );
}
