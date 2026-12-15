import { NextResponse } from 'next/server';
import { ssoConfig } from '@/lib/sso';

export const dynamic = 'force-dynamic';

/** Tells the sign-in page whether to show "Sign in with Microsoft". */
export async function GET() {
  return NextResponse.json({ microsoft: Boolean(ssoConfig()) }, { headers: { 'Cache-Control': 'no-store' } });
}
