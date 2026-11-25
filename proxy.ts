import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "./lib/auth";
export async function proxy(request: NextRequest) {
  try { await getCurrentUser(request); return NextResponse.next(); }
  catch (error) {
    const unauthenticated=['Unauthenticated','Demo account disabled'].includes((error as Error).message);
    if(!unauthenticated)return request.nextUrl.pathname.startsWith('/api/')?NextResponse.json({error:'Workspace service unavailable. Please retry.'},{status:503}):new NextResponse('<!doctype html><html><head><title>PeopleFlow unavailable</title></head><body><h1>Your workspace is temporarily unavailable</h1><p>Please retry in a moment. Your saved work remains in the database.</p><a href="/workspace">Retry workspace</a></body></html>',{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
    if (request.nextUrl.pathname.startsWith("/api/")) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    return NextResponse.redirect(new URL("/signin", request.url));
  }
}
export const config = { matcher: ["/workspace/:path*", "/api/((?!auth/|jobs/daily$).*)"] };
