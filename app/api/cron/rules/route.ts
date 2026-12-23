import { NextResponse } from 'next/server';
import { runTimedRules } from '@/lib/handoffs';
import { sendDailyDigests } from '@/lib/notify-email';

// Called once a day by Vercel Cron (vercel.json) or, on Azure, by .github/workflows/daily-rules.yml.
// Both send CRON_SECRET as a bearer token.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  await runTimedRules(true);
  // Once a day, the summary email for people who chose it.
  await sendDailyDigests();
  return NextResponse.json({ ok: true });
}
