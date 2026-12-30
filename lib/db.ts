import { AsyncLocalStorage } from 'node:async_hooks';
import { Pool, types, type PoolClient } from 'pg';
import { FILE_PROJECTS } from './file-projects';

/** Per-request database timing, reported to the browser in a Server-Timing header. */
export const dbTiming = new AsyncLocalStorage<{ n: number; ms: number }>();
async function timed<T>(p: Promise<T>): Promise<T> {
  const s = dbTiming.getStore();
  if (!s) return p;
  const t = performance.now();
  try { return await p; } finally { s.n += 1; s.ms += performance.now() - t; }
}

// Keep DATE values as plain YYYY-MM-DD strings.
types.setTypeParser(1082, (v: string) => v);
// BIGINT counts come back as numbers.
types.setTypeParser(20, (v: string) => Number(v));

const globalForPool = globalThis as unknown as { loomPool?: Pool; loomReady?: Promise<void> };

function pool(): Pool {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  if (!globalForPool.loomPool) {
    const url = process.env.DATABASE_URL;
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
    globalForPool.loomPool = new Pool({
      connectionString: url,
      max: 5,
      ssl: local || /sslmode=disable/.test(url) ? undefined : { rejectUnauthorized: false },
    });
  }
  return globalForPool.loomPool;
}

export async function q<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  await ready();
  const res = await timed(pool().query(text, params));
  return res.rows as T[];
}

export async function one<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await q<T>(text, params);
  return rows[0] ?? null;
}

export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  await ready();
  const c = await pool().connect();
  // Count transaction queries in the request's timing too; the pooled client gets its own query back afterwards.
  const own = c.query;
  if (dbTiming.getStore()) c.query = ((...args: Parameters<PoolClient['query']>) => timed((own as (...a: unknown[]) => Promise<unknown>).apply(c, args))) as PoolClient['query'];
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.query = own;
    c.release();
  }
}

// All tables carry a wm_ prefix so they never collide with older data in the same database.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS wm_users (
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL, color TEXT NOT NULL DEFAULT '#3b7ddd',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS wm_sessions (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES wm_users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL);
CREATE TABLE IF NOT EXISTS wm_workspaces (
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL DEFAULT '#16a3a8',
  position INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS wm_boards (
  id SERIAL PRIMARY KEY, workspace_id INTEGER NOT NULL REFERENCES wm_workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', columns JSONB NOT NULL DEFAULT '[]',
  position INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS wm_groups (
  id SERIAL PRIMARY KEY, board_id INTEGER NOT NULL REFERENCES wm_boards(id) ON DELETE CASCADE,
  title TEXT NOT NULL, color TEXT NOT NULL, position DOUBLE PRECISION NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS wm_items (
  id SERIAL PRIMARY KEY, board_id INTEGER NOT NULL REFERENCES wm_boards(id) ON DELETE CASCADE,
  group_id INTEGER NOT NULL REFERENCES wm_groups(id) ON DELETE CASCADE,
  name TEXT NOT NULL, values JSONB NOT NULL DEFAULT '{}', position DOUBLE PRECISION NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES wm_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE INDEX IF NOT EXISTS wm_items_board ON wm_items(board_id);
CREATE TABLE IF NOT EXISTS wm_updates (
  id SERIAL PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES wm_items(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES wm_users(id) ON DELETE SET NULL, body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE INDEX IF NOT EXISTS wm_updates_item ON wm_updates(item_id);
CREATE TABLE IF NOT EXISTS wm_activity (
  id SERIAL PRIMARY KEY, board_id INTEGER NOT NULL REFERENCES wm_boards(id) ON DELETE CASCADE,
  item_id INTEGER REFERENCES wm_items(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES wm_users(id) ON DELETE SET NULL, text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE INDEX IF NOT EXISTS wm_activity_item ON wm_activity(item_id);
CREATE TABLE IF NOT EXISTS wm_automations (
  id SERIAL PRIMARY KEY, board_id INTEGER NOT NULL REFERENCES wm_boards(id) ON DELETE CASCADE,
  trigger JSONB NOT NULL, action JSONB NOT NULL, enabled BOOLEAN NOT NULL DEFAULT TRUE,
  runs INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS wm_dashboards (
  id SERIAL PRIMARY KEY, workspace_id INTEGER NOT NULL REFERENCES wm_workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL, board_ids INTEGER[] NOT NULL DEFAULT '{}', widgets JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS wm_notifications (
  id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES wm_users(id) ON DELETE CASCADE,
  item_id INTEGER REFERENCES wm_items(id) ON DELETE CASCADE,
  board_id INTEGER REFERENCES wm_boards(id) ON DELETE CASCADE,
  text TEXT NOT NULL, read BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS wm_password_resets (
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES wm_users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL, used_at TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS wm_ideas (
  id SERIAL PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'project', stage TEXT NOT NULL DEFAULT 'idea', priority TEXT NOT NULL DEFAULT 'medium',
  owner_id INTEGER REFERENCES wm_users(id) ON DELETE SET NULL,
  submitted_by INTEGER REFERENCES wm_users(id) ON DELETE SET NULL,
  workspace_id INTEGER REFERENCES wm_workspaces(id) ON DELETE SET NULL,
  board_id INTEGER REFERENCES wm_boards(id) ON DELETE SET NULL,
  details JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS wm_settings (key TEXT PRIMARY KEY, value JSONB NOT NULL);
ALTER TABLE wm_users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'member';
ALTER TABLE wm_boards ADD COLUMN IF NOT EXISTS overview JSONB NOT NULL DEFAULT '{}';
ALTER TABLE wm_items ADD COLUMN IF NOT EXISTS handoff JSONB;
CREATE TABLE IF NOT EXISTS wm_handoffs (
  id SERIAL PRIMARY KEY, board_id INTEGER NOT NULL REFERENCES wm_boards(id) ON DELETE CASCADE,
  item_id INTEGER NOT NULL REFERENCES wm_items(id) ON DELETE CASCADE,
  confirm_item_id INTEGER REFERENCES wm_items(id) ON DELETE SET NULL,
  from_user INTEGER REFERENCES wm_users(id) ON DELETE SET NULL, to_user INTEGER REFERENCES wm_users(id) ON DELETE SET NULL,
  from_team TEXT NOT NULL DEFAULT '', to_team TEXT NOT NULL DEFAULT '', ask TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', due DATE, response TEXT NOT NULL DEFAULT '',
  stuck_notified BOOLEAN NOT NULL DEFAULT FALSE, resolved_by INTEGER REFERENCES wm_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), resolved_at TIMESTAMPTZ);
CREATE INDEX IF NOT EXISTS wm_handoffs_status ON wm_handoffs(status);
CREATE TABLE IF NOT EXISTS wm_rule_log (
  rule TEXT NOT NULL, item_id INTEGER NOT NULL REFERENCES wm_items(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (rule, item_id));
CREATE TABLE IF NOT EXISTS wm_revoked_emails (email TEXT PRIMARY KEY, revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS wm_roles (
  id SERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE, base TEXT NOT NULL DEFAULT 'member',
  features JSONB NOT NULL DEFAULT '[]', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
ALTER TABLE wm_users ADD COLUMN IF NOT EXISTS custom_role_id INTEGER REFERENCES wm_roles(id) ON DELETE SET NULL;
ALTER TABLE wm_workspaces ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE wm_users ADD COLUMN IF NOT EXISTS department TEXT NOT NULL DEFAULT '';
ALTER TABLE wm_users ADD COLUMN IF NOT EXISTS hours_per_week REAL NOT NULL DEFAULT 6;
ALTER TABLE wm_users ADD COLUMN IF NOT EXISTS manager_id INTEGER REFERENCES wm_users(id) ON DELETE SET NULL;
-- Microsoft Entra ID sign-in: tenant id and object id of the person, as tid:oid.
ALTER TABLE wm_users ADD COLUMN IF NOT EXISTS sso_subject TEXT;
-- Notification emails: the person's choice (instant, daily, off) or NULL for the company default.
ALTER TABLE wm_users ADD COLUMN IF NOT EXISTS email_pref TEXT;
ALTER TABLE wm_notifications ADD COLUMN IF NOT EXISTS emailed_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS wm_notifications_unemailed ON wm_notifications (user_id, created_at) WHERE emailed_at IS NULL;
CREATE TABLE IF NOT EXISTS wm_email_log (
  id SERIAL PRIMARY KEY, user_id INTEGER REFERENCES wm_users(id) ON DELETE SET NULL,
  email TEXT NOT NULL, kind TEXT NOT NULL, subject TEXT NOT NULL, status TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS wm_email_log_created ON wm_email_log (created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS wm_users_sso_subject ON wm_users (sso_subject) WHERE sso_subject IS NOT NULL;
ALTER TABLE wm_groups ADD COLUMN IF NOT EXISTS owner_id INTEGER REFERENCES wm_users(id) ON DELETE SET NULL;
CREATE TABLE IF NOT EXISTS wm_rollout (
  item_id INTEGER NOT NULL REFERENCES wm_items(id) ON DELETE CASCADE, location TEXT NOT NULL,
  state TEXT NOT NULL, updated_by INTEGER REFERENCES wm_users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (item_id, location));
-- A clinic task's own owner and due date at a region or a clinic (the clinic's wins). No row: the defaults.
CREATE TABLE IF NOT EXISTS wm_rollout_plan (
  item_id INTEGER NOT NULL REFERENCES wm_items(id) ON DELETE CASCADE, kind TEXT NOT NULL, place TEXT NOT NULL,
  owner_id INTEGER REFERENCES wm_users(id) ON DELETE SET NULL, due TEXT,
  updated_by INTEGER REFERENCES wm_users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (item_id, kind, place));
CREATE INDEX IF NOT EXISTS wm_rollout_plan_owner ON wm_rollout_plan (owner_id);
CREATE TABLE IF NOT EXISTS wm_scores (
  board_id INTEGER NOT NULL REFERENCES wm_boards(id) ON DELETE CASCADE, month TEXT NOT NULL, location TEXT NOT NULL,
  question TEXT NOT NULL, yes BOOLEAN NOT NULL, updated_by INTEGER REFERENCES wm_users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (board_id, month, location, question));
CREATE TABLE IF NOT EXISTS wm_reviews (
  id SERIAL PRIMARY KEY, board_id INTEGER NOT NULL REFERENCES wm_boards(id) ON DELETE CASCADE,
  due DATE NOT NULL, status TEXT NOT NULL DEFAULT 'open', notes TEXT NOT NULL DEFAULT '',
  decision TEXT, decided_by INTEGER REFERENCES wm_users(id) ON DELETE SET NULL, decided_at TIMESTAMPTZ,
  UNIQUE (board_id, due));
CREATE TABLE IF NOT EXISTS wm_subtasks (
  id SERIAL PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES wm_items(id) ON DELETE CASCADE,
  name TEXT NOT NULL, done BOOLEAN NOT NULL DEFAULT FALSE,
  assignee INTEGER REFERENCES wm_users(id) ON DELETE SET NULL, due DATE,
  position DOUBLE PRECISION NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE INDEX IF NOT EXISTS wm_subtasks_item ON wm_subtasks(item_id);
-- The earliest account is the admin when nobody else is.
UPDATE wm_users SET role = 'admin' WHERE id = (SELECT MIN(id) FROM wm_users) AND NOT EXISTS (SELECT 1 FROM wm_users WHERE role = 'admin');
CREATE INDEX IF NOT EXISTS wm_notifications_user ON wm_notifications(user_id, read);
-- Tasks this task waits on (linked steps), all in the same project.
ALTER TABLE wm_items ADD COLUMN IF NOT EXISTS depends_on INTEGER[] NOT NULL DEFAULT '{}';

-- Repeating tasks: how often, and the next task made when this one was done (so it is made once).
ALTER TABLE wm_items ADD COLUMN IF NOT EXISTS repeat TEXT;
ALTER TABLE wm_items ADD COLUMN IF NOT EXISTS repeated_to INTEGER REFERENCES wm_items(id) ON DELETE SET NULL;
ALTER TABLE wm_items ADD COLUMN IF NOT EXISTS per_clinic BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE wm_items ADD COLUMN IF NOT EXISTS clinic_scope JSONB;
ALTER TABLE wm_items ADD COLUMN IF NOT EXISTS clinic_marker TEXT;

-- When a task was marked done, for on-time scores.
ALTER TABLE wm_items ADD COLUMN IF NOT EXISTS done_at TIMESTAMPTZ;
-- Tasks already done before this was tracked count as done when they were last changed.
UPDATE wm_items i SET done_at = i.updated_at FROM wm_boards b, jsonb_array_elements(b.columns) col, jsonb_array_elements(COALESCE(col->'labels', '[]')) l
WHERE i.done_at IS NULL AND b.id = i.board_id AND col->>'type' = 'status' AND COALESCE((l->>'done')::boolean, FALSE) AND i.values->>(col->>'id') = l->>'id';

-- Subtasks are tasks with a parent task: same columns, same reports. One level deep, always in the parent's phase.
ALTER TABLE wm_items ADD COLUMN IF NOT EXISTS parent_id INTEGER REFERENCES wm_items(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS wm_items_parent ON wm_items(parent_id);
-- Move checklist-style subtasks (the first version) into real tasks under their parent, then clear them.
-- A board whose subtasks used a person, due date or done tick it has no column for gets that column first, so nothing is lost.
UPDATE wm_boards b SET columns = b.columns || '[{"id":"c_substatus","title":"Status","type":"status","labels":[{"id":"s_todo","label":"Not started","color":"#9aa5b1"},{"id":"s_doing","label":"In progress","color":"#f2a93b"},{"id":"s_stuck","label":"Stuck","color":"#e0505b"},{"id":"s_done","label":"Done","color":"#1f9d6b","done":true}]}]'::jsonb
WHERE EXISTS (SELECT 1 FROM wm_subtasks s JOIN wm_items i ON i.id = s.item_id WHERE i.board_id = b.id)
  AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(b.columns) c, jsonb_array_elements(COALESCE(c->'labels', '[]')) l
    WHERE c->>'type' = 'status' AND COALESCE((l->>'done')::boolean, FALSE));
UPDATE wm_boards b SET columns = b.columns || '[{"id":"c_subowner","title":"Owner","type":"person"}]'::jsonb
WHERE EXISTS (SELECT 1 FROM wm_subtasks s JOIN wm_items i ON i.id = s.item_id WHERE i.board_id = b.id AND s.assignee IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(b.columns) c WHERE c->>'type' = 'person');
UPDATE wm_boards b SET columns = b.columns || '[{"id":"c_subdue","title":"Due date","type":"date"}]'::jsonb
WHERE EXISTS (SELECT 1 FROM wm_subtasks s JOIN wm_items i ON i.id = s.item_id WHERE i.board_id = b.id AND s.due IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(b.columns) c WHERE c->>'type' = 'date');
WITH moved AS (
  SELECT s.id AS sid, i.id AS parent, i.board_id, i.group_id, s.name, s.position, s.done, s.assignee, s.due,
    (SELECT c->>'id' FROM jsonb_array_elements(b.columns) c WHERE c->>'type' = 'person' LIMIT 1) AS pcol,
    (SELECT c->>'id' FROM jsonb_array_elements(b.columns) c WHERE c->>'type' = 'date' LIMIT 1) AS dcol,
    sc->>'id' AS scol,
    (SELECT l->>'id' FROM jsonb_array_elements(COALESCE(sc->'labels', '[]')) l WHERE COALESCE((l->>'done')::boolean, FALSE) LIMIT 1) AS done_label,
    (SELECT l->>'id' FROM jsonb_array_elements(COALESCE(sc->'labels', '[]')) l LIMIT 1) AS first_label
  FROM wm_subtasks s JOIN wm_items i ON i.id = s.item_id JOIN wm_boards b ON b.id = i.board_id
  -- The first status column that has a done label.
  LEFT JOIN LATERAL (SELECT c FROM jsonb_array_elements(b.columns) c WHERE c->>'type' = 'status'
    AND EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(c->'labels', '[]')) l WHERE COALESCE((l->>'done')::boolean, FALSE)) LIMIT 1) st(sc) ON TRUE
), ins AS (
  INSERT INTO wm_items (board_id, group_id, name, values, position, parent_id, done_at)
  SELECT board_id, group_id, name,
    jsonb_strip_nulls(jsonb_build_object(
      COALESCE(pcol, '_p'), CASE WHEN assignee IS NULL THEN NULL ELSE jsonb_build_array(assignee) END,
      COALESCE(dcol, '_d'), to_char(due, 'YYYY-MM-DD'),
      COALESCE(scol, '_s'), CASE WHEN done THEN done_label ELSE first_label END)) - '_p' - '_d' - '_s',
    position, parent, CASE WHEN done THEN NOW() END
  FROM moved RETURNING 1
)
DELETE FROM wm_subtasks WHERE id IN (SELECT sid FROM moved);

-- Roles made before "All projects, not just their org" existed keep seeing every project. Runs once.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM wm_settings WHERE key = 'migrated_everyone') THEN
    UPDATE wm_roles SET features = features || '["everyone"]'::jsonb WHERE NOT features ? 'everyone';
    INSERT INTO wm_settings (key, value) VALUES ('migrated_everyone', 'true');
  END IF;
END $$;

-- Demo data loaded before the is_demo flag existed: adopt it only when its handoffs involve the demo people, never by name alone.
UPDATE wm_workspaces w SET is_demo = TRUE WHERE NOT w.is_demo AND w.name = 'Demo company' AND EXISTS (
  SELECT 1 FROM wm_boards b JOIN wm_handoffs h ON h.board_id = b.id JOIN wm_users u ON u.id IN (h.from_user, h.to_user)
  WHERE b.workspace_id = w.id AND u.email LIKE '%@demo.loomwork.invalid');

-- Deleted departments, projects, phases and tasks, kept for 30 days with every row they took with them.
CREATE TABLE IF NOT EXISTS wm_trash (
  id SERIAL PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '',
  workspace_id INTEGER, board_id INTEGER,
  deleted_by INTEGER REFERENCES wm_users(id) ON DELETE SET NULL, deleted_by_name TEXT NOT NULL DEFAULT '',
  deleted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), data JSONB NOT NULL);
-- Who deleted, restored or changed what. Never cascades, so it outlives what it describes.
CREATE TABLE IF NOT EXISTS wm_audit (
  id SERIAL PRIMARY KEY, user_id INTEGER REFERENCES wm_users(id) ON DELETE SET NULL, user_name TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL, detail TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE INDEX IF NOT EXISTS wm_audit_time ON wm_audit(created_at DESC);
-- The projects and departments each person starred, for their own sidebar.
CREATE TABLE IF NOT EXISTS wm_favorites (
  user_id INTEGER NOT NULL REFERENCES wm_users(id) ON DELETE CASCADE,
  board_id INTEGER REFERENCES wm_boards(id) ON DELETE CASCADE,
  workspace_id INTEGER REFERENCES wm_workspaces(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (num_nonnulls(board_id, workspace_id) = 1), UNIQUE (user_id, board_id), UNIQUE (user_id, workspace_id));

-- Departments were typed straight into the sidebar before every dropdown used the company's list: put them on that list,
-- after any already there. Leaves out the demo and the starter "General". Runs once, so one an admin removes stays removed.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM wm_settings WHERE key = 'migrated_departments') THEN
    INSERT INTO wm_settings (key, value)
    SELECT 'departments', COALESCE((SELECT value FROM wm_settings WHERE key = 'departments'), '[]'::jsonb) || jsonb_agg(n.name ORDER BY n.position, n.id)
    FROM (SELECT DISTINCT ON (lower(btrim(w.name))) btrim(w.name) AS name, w.position, w.id FROM wm_workspaces w
      WHERE NOT w.is_demo AND lower(btrim(w.name)) NOT IN ('', 'general') AND NOT EXISTS (
        SELECT 1 FROM wm_settings s CROSS JOIN LATERAL jsonb_array_elements_text(s.value) d(name)
        WHERE s.key = 'departments' AND lower(btrim(d.name)) = lower(btrim(w.name)))
      ORDER BY lower(btrim(w.name)), w.id) n
    HAVING COUNT(*) > 0
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
    INSERT INTO wm_settings (key, value) VALUES ('migrated_departments', 'true');
  END IF;
END $$;

-- Projects whose Overview named one department while they sat under another in the sidebar.
${FILE_PROJECTS}`;

// Changes whenever SCHEMA does.
const SCHEMA_VERSION = (() => { let h = 0; for (let i = 0; i < SCHEMA.length; i++) h = (h * 31 + SCHEMA.charCodeAt(i)) | 0; return `v${(h >>> 0).toString(36)}`; })();

function ready(): Promise<void> {
  if (!globalForPool.loomReady) {
    globalForPool.loomReady = (async () => {
      const c = await pool().connect();
      try {
        // A cold start only replays the schema when it has changed since the last run: one quick read instead of ~30 statements.
        const cur = await c.query<{ value: string }>("SELECT value FROM wm_settings WHERE key = 'schema_version'").catch(() => null);
        if (cur?.rows[0]?.value === SCHEMA_VERSION) return;
        await c.query('SELECT pg_advisory_lock(727001)');
        try {
          await c.query(SCHEMA);
          await c.query("INSERT INTO wm_settings (key, value) VALUES ('schema_version', to_jsonb($1::text)) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [SCHEMA_VERSION]);
        } finally {
          await c.query('SELECT pg_advisory_unlock(727001)');
        }
      } finally {
        c.release();
      }
    })().catch((e) => { globalForPool.loomReady = undefined; throw e; });
  }
  return globalForPool.loomReady;
}
