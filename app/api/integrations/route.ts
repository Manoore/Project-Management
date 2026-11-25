import {secureRoute} from '@/lib/route-access';
import { NextResponse } from "next/server";
import { ensureDatabase, sql } from "@/lib/db";
import { canManageProjects, getCurrentUser } from "@/lib/auth";

async function GETImpl() { if (!await ensureDatabase()) return NextResponse.json([]); return NextResponse.json(await sql!`SELECT id, name, endpoint, events, enabled, created_by AS "createdBy" FROM integration_webhooks ORDER BY id DESC`); }
async function POSTImpl(request: Request) { const user = await getCurrentUser(request); if (!canManageProjects(user)) return NextResponse.json({ error: "Only managers can manage integrations" }, { status: 403 }); const body = await request.json(); if (!body.name || !body.endpoint) return NextResponse.json({ error: "Name and endpoint are required" }, { status: 400 }); if (!await ensureDatabase()) return NextResponse.json({error:"Database unavailable. Nothing was saved."},{status:503}); const rows = await sql!`INSERT INTO integration_webhooks (name, endpoint, events, created_by) VALUES (${body.name}, ${body.endpoint}, ${JSON.stringify(body.events ?? [])}::jsonb, ${user.name}) RETURNING id, name, endpoint, events, enabled, created_by AS "createdBy"`; return NextResponse.json(rows[0], { status: 201 }); }
async function PATCHImpl(request: Request) { const user = await getCurrentUser(request); if (!canManageProjects(user)) return NextResponse.json({ error: "Only managers can manage integrations" }, { status: 403 }); const body = await request.json(); if (!await ensureDatabase()) return NextResponse.json({error:"Database unavailable. Nothing was saved."},{status:503}); const rows = await sql!`UPDATE integration_webhooks SET enabled = COALESCE(${body.enabled ?? null}, enabled), events = COALESCE(${body.events ? JSON.stringify(body.events) : null}::jsonb, events) WHERE id = ${Number(body.id)} RETURNING id, name, endpoint, events, enabled, created_by AS "createdBy"`; return NextResponse.json(rows[0] ?? { error: "Integration not found" }, { status: rows[0] ? 200 : 404 }); }

export const GET=secureRoute(GETImpl,false,true);

export const POST=secureRoute(POSTImpl,true,true);

export const PATCH=secureRoute(PATCHImpl,true,true);
