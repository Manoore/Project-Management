import {NextResponse} from 'next/server';
import {sql} from '@/lib/db';
import {deliveryAccess} from '@/lib/delivery-access';
import {cronConfigured} from '@/lib/cron-auth';
export async function GET(request:Request){try{const id=Number(new URL(request.url).searchParams.get('projectId')),access=await deliveryAccess(request,id);if(access instanceof NextResponse)return access;const rows=await sql!`SELECT MAX(last_run_at) AS "lastCheckedAt",COUNT(*) FILTER(WHERE enabled AND NOT archived)::int AS "activeSchedules" FROM recurring_schedules WHERE project_id=${id}`;return NextResponse.json({configured:cronConfigured(),canRun:access.user.accessRole==='admin',calendar:'UTC',...rows[0]},{headers:{'Cache-Control':'no-store'}});}catch{return NextResponse.json({error:'Scheduler status unavailable'},{status:503});}}
