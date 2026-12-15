import { NextResponse } from 'next/server';
import { q } from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * Speed check, open to anyone and free of data: where this server runs, where the database lives,
 * and how long one round trip to the database takes. Nothing here names a user or a project.
 */
export async function GET() {
  const t0 = Date.now();
  let warm = 0;
  const trips: number[] = [];
  let error = '';
  try {
    await q('SELECT 1'); warm = Date.now() - t0;
    for (let i = 0; i < 3; i++) { const t = Date.now(); await q('SELECT 1'); trips.push(Date.now() - t); }
  } catch (e) { error = (e as Error).message.slice(0, 120); }
  let dbHost = '';
  try { dbHost = new URL(process.env.DATABASE_URL ?? '').hostname.split('.').slice(1).join('.'); } catch { /* no URL */ }
  return NextResponse.json({
    serverRegion: process.env.VERCEL_REGION ?? process.env.REGION_NAME ?? 'local',
    databaseHost: dbHost,
    firstQueryMs: warm, roundTripMs: trips, error,
  }, { headers: { 'Cache-Control': 'no-store' } });
}
