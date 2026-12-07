import type {sql as database} from './db';
export async function ensureHelpSchema(db:NonNullable<typeof database>){
 await db`CREATE TABLE IF NOT EXISTS help_progress(employee_name TEXT NOT NULL REFERENCES employees(name) ON DELETE CASCADE,guide_id TEXT NOT NULL,reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),PRIMARY KEY(employee_name,guide_id))`;
}
