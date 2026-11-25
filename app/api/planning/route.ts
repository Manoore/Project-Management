import {NextResponse} from 'next/server';
import {GET as goals} from '../goals/route';
import {GET as roadmap} from '../roadmap/route';
export async function GET(request:Request){const [g,r]=await Promise.all([goals(request),roadmap(request)]);if(!g.ok)return g;if(!r.ok)return r;return NextResponse.json({goals:await g.json(),...await r.json()},{headers:{'Cache-Control':'no-store'}});}
