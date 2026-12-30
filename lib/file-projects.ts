import type { PoolClient } from 'pg';
import { PALETTE } from './types';

const same = (a: string, b: string) => `lower(btrim(${a})) = lower(btrim(${b}))`;
const DEPT = "COALESCE(b.overview->>'department', '')";

/**
 * Puts every project in the sidebar department named on its Overview, adding that department to the sidebar when it is
 * on the company's list (or while there is no list). Demo projects stay in the demo department and no other project moves
 * into it, so removing the demo removes the demo and nothing else. Safe to run any number of times.
 */
export const FILE_PROJECTS = `
INSERT INTO wm_workspaces (name, color, position)
SELECT n.name, (ARRAY[${PALETTE.slice(0, 11).map((c) => `'${c}'`).join(',')}])[1 + (n.nth + (SELECT COUNT(*) FROM wm_workspaces)) % 11],
  (SELECT COALESCE(MAX(position), 0) FROM wm_workspaces) + n.nth
FROM (
  SELECT d.name, ROW_NUMBER() OVER (ORDER BY d.name) AS nth FROM (
    SELECT DISTINCT ON (lower(btrim(${DEPT}))) COALESCE(l.name, btrim(${DEPT})) AS name
    FROM wm_boards b JOIN wm_workspaces w ON w.id = b.workspace_id
    LEFT JOIN (SELECT jsonb_array_elements_text(value) AS name FROM wm_settings WHERE key = 'departments') l ON ${same('l.name', DEPT)}
    WHERE btrim(${DEPT}) <> '' AND NOT w.is_demo
      AND (l.name IS NOT NULL OR NOT EXISTS (SELECT 1 FROM wm_settings WHERE key = 'departments' AND value <> '[]'::jsonb))
      AND NOT EXISTS (SELECT 1 FROM wm_workspaces x WHERE NOT x.is_demo AND ${same('x.name', DEPT)})
    ORDER BY lower(btrim(${DEPT})), b.id) d) n;
UPDATE wm_boards t SET workspace_id = m.ws, position = m.last + m.nth
FROM (
  SELECT b.id, x.id AS ws, (SELECT COALESCE(MAX(p.position), 0) FROM wm_boards p WHERE p.workspace_id = x.id) AS last,
    ROW_NUMBER() OVER (PARTITION BY x.id ORDER BY b.position, b.id) AS nth
  FROM wm_boards b JOIN wm_workspaces w ON w.id = b.workspace_id
  JOIN LATERAL (SELECT id FROM wm_workspaces x WHERE NOT x.is_demo AND ${same('x.name', DEPT)} ORDER BY x.id LIMIT 1) x ON TRUE
  WHERE btrim(${DEPT}) <> '' AND NOT w.is_demo AND NOT ${same('w.name', DEPT)}) m
WHERE t.id = m.id;
`;

/** Call after a project's department, or the company's department list, changes. */
export async function fileProjects(c: PoolClient) {
  // One at a time, so two people picking the same new department never make it twice.
  await c.query('SELECT pg_advisory_xact_lock(727002)');
  await c.query(FILE_PROJECTS);
}
