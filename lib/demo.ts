// A realistic demo company, so every view has something to show. Everything it creates can be removed again.
import type { PoolClient } from 'pg';
import { tx } from './db';
import { getSettings } from './auth';
import { defaultColumn, newId } from './board-logic';
import { PALETTE, type Column, type Location, type Measure, type Overview } from './types';

export const DEMO_WORKSPACE = 'Demo company';
export const DEMO_DOMAIN = 'demo.loomwork.invalid';

const GOALS = ['Patient experience', 'Growth and revenue', 'Awareness of services'];
const DEPTS = ['Operations', 'Marketing', 'IT', 'Clinical', 'Primary Care', 'Compliance'];
const LOCATIONS: Location[] = [
  ['Lakeside', 'North'], ['Harbor View', 'North'], ['Maple Ridge', 'North'],
  ['Cedar Falls', 'East'], ['Riverside', 'East'], ['Oak Park', 'East'],
  ['Pine Hill', 'South'], ['Brookfield', 'South'], ['Fairview', 'South'],
  ['Westgate', 'West'], ['Summit', 'West'], ['Elm Grove', 'West'],
].map(([name, region]) => ({ name, region }));
const PEOPLE: [string, string, number][] = [
  ['Maya Torres', 'Operations', 12], ['Sam Okafor', 'Operations', 6], ['Priya Nair', 'Operations', 6],
  ['Leo Brandt', 'Marketing', 12], ['Grace Lin', 'Marketing', 8],
  ['Omar Haddad', 'IT', 10], ['Dr. Ana Ruiz', 'Clinical', 4],
  ['Jonah Weiss', 'Primary Care', 8], ['Elena Petrova', 'Compliance', 6], ['Chris Doyle', 'Operations', 4],
];

const REPORTS: [string, string][] = [
  ['Sam Okafor', 'Maya Torres'], ['Priya Nair', 'Maya Torres'], ['Chris Doyle', 'Sam Okafor'], ['Leo Brandt', 'Maya Torres'],
  ['Grace Lin', 'Leo Brandt'], ['Omar Haddad', 'Maya Torres'], ['Dr. Ana Ruiz', 'Maya Torres'], ['Jonah Weiss', 'Dr. Ana Ruiz'],
  ['Elena Petrova', 'Dr. Ana Ruiz'],
];
const GOAL_DETAILS: [string, string, string, string, string][] = [
  ['Patient experience', 'Maya Torres', 'Clinics at 90%+ compliance', '90%', '58%'],
  ['Growth and revenue', 'Leo Brandt', 'New patients a month', '1,200', '940'],
];

const day = (n: number) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const month = (back: number) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - back); return d.toISOString().slice(0, 7); };

type Task = { name: string; who: string[]; status: 's_todo' | 's_doing' | 's_stuck' | 's_done'; due: number; est: number; actual?: number; prio?: 'p_low' | 'p_med' | 'p_high' | 'p_crit'; handoff?: [string, string, string] };
type Project = {
  name: string; goal: string; dept: string; owner: string; sponsor: string; start: number; goLive: number;
  measures: [string, string, string, string, Measure['frequency'], string, number][];
  phases: [string, Task[]][]; locations?: number; scoreItems?: string[]; description: string;
};

const PROJECTS: Project[] = [
  {
    name: 'Free blood pressure checks', goal: 'Awareness of services', dept: 'Operations', owner: 'Maya Torres', sponsor: 'Jonah Weiss',
    start: -21, goLive: 18, locations: 12, description: 'Bring new people into slower clinics with a free blood pressure check, and connect those without a primary care provider.',
    measures: [['New patients from BP checks', '400 a quarter', '0', '86', 'weekly', 'Maya Torres', -3], ['Referred to primary care', '25%', '0', '18%', 'monthly', 'Jonah Weiss', -40]],
    phases: [
      ['1 · Prepare', [
        { name: 'Approve program name and scope', who: ['Jonah Weiss'], status: 's_doing', due: 2, est: 2, prio: 'p_crit' },
        { name: 'Order validated BP monitors and 3 cuff sizes', who: ['Sam Okafor'], status: 's_done', due: -6, est: 3, actual: 4 },
        { name: 'Print intake forms and results cards', who: ['Leo Brandt'], status: 's_done', due: -4, est: 6, actual: 6, handoff: ['Priya Nair', 'Operations', 'Forms received at every pilot clinic'] },
        { name: 'Protocol thresholds for results card wording', who: ['Dr. Ana Ruiz'], status: 's_stuck', due: -2, est: 3, prio: 'p_high' },
      ]],
      ['2 · Pilot at 8 clinics', [
        { name: 'Train front desk on protocol and scripts', who: ['Maya Torres', 'Priya Nair'], status: 's_doing', due: 4, est: 8 },
        { name: 'Post free BP check hours', who: ['Sam Okafor'], status: 's_todo', due: 3, est: 2 },
        { name: 'Test digital intake QR code', who: ['Omar Haddad'], status: 's_doing', due: 9, est: 5 },
        { name: 'Primary care booking link tested', who: ['Jonah Weiss'], status: 's_todo', due: 11, est: 3 },
      ]],
      ['3 · Full rollout', [
        { name: 'Kick signs at entrance and curb', who: ['Leo Brandt'], status: 's_todo', due: 16, est: 6 },
        { name: 'Flyers with 5 community partners', who: ['Grace Lin'], status: 's_todo', due: 30, est: 5 },
      ]],
    ],
  },
  {
    name: 'Hospitality standard', goal: 'Patient experience', dept: 'Operations', owner: 'Priya Nair', sponsor: 'Maya Torres',
    start: -75, goLive: 5, locations: 12, description: 'Every patient is greeted, offered water and thanked, in every clinic, every visit.',
    scoreItems: ['Popsicles offered to children', 'Water offered in waiting room', 'Congratulations on occ med physicals', 'Occ med waiting room tidy'],
    measures: [['Clinics at 90%+ compliance', '90%', '41%', '69%', 'monthly', 'Elena Petrova', -10]],
    phases: [
      ['Set the standard', [
        { name: 'Write the hospitality checklist', who: ['Priya Nair'], status: 's_done', due: -60, est: 4, actual: 5 },
        { name: 'Popsicle signs printed and shipped', who: ['Leo Brandt'], status: 's_done', due: -8, est: 4, actual: 6, handoff: ['Sam Okafor', 'Operations', 'Signs received and posted at each clinic'] },
      ]],
      ['Monthly checks', [
        { name: 'December clinic visits', who: ['Sam Okafor', 'Chris Doyle'], status: 's_doing', due: -1, est: 10 },
        { name: 'Refresher plan for the lowest region', who: ['Priya Nair'], status: 's_todo', due: -3, est: 4, prio: 'p_high' },
        { name: 'Coach clinics between 70 and 89%', who: ['Chris Doyle'], status: 's_todo', due: 6, est: 6 },
      ]],
    ],
  },
  {
    name: 'Patient engagement messages', goal: 'Patient experience', dept: 'IT', owner: 'Omar Haddad', sponsor: 'Maya Torres',
    start: -50, goLive: 12, locations: 6, description: 'Automatic follow-up messages after each visit type.',
    measures: [['48-hour follow-up sent', '95%', '60%', '91%', 'weekly', 'Omar Haddad', -2]],
    phases: [
      ['Build', [
        { name: 'Diagnosis message templates', who: ['Omar Haddad'], status: 's_done', due: -20, est: 12, actual: 11 },
        { name: 'Visit-type routing rules', who: ['Omar Haddad'], status: 's_done', due: -9, est: 10, actual: 12 },
        { name: 'BP check module', who: ['Omar Haddad'], status: 's_doing', due: 6, est: 14 },
      ]],
      ['Launch', [
        { name: 'Pilot with two clinics', who: ['Omar Haddad', 'Sam Okafor'], status: 's_todo', due: 10, est: 6 },
        { name: 'Staff tip sheet', who: ['Grace Lin'], status: 's_todo', due: 12, est: 3 },
      ]],
    ],
  },
  {
    name: 'Standardize clinic signage', goal: 'Awareness of services', dept: 'Marketing', owner: 'Leo Brandt', sponsor: 'Maya Torres',
    start: -40, goLive: -2, locations: 8, description: 'Same signs, same places, in every clinic.',
    measures: [['Clinics with signage to standard', 'All 12', '0', '5', 'weekly', 'Leo Brandt', -12]],
    phases: [
      ['Design', [{ name: 'Sign family approved', who: ['Leo Brandt'], status: 's_done', due: -30, est: 6, actual: 9 }]],
      ['Install', [
        { name: 'Install exterior signs', who: ['Grace Lin', 'Sam Okafor'], status: 's_doing', due: -5, est: 12 },
        { name: 'Install interior wayfinding', who: ['Grace Lin'], status: 's_todo', due: -1, est: 8 },
        { name: 'Google Business Profiles updated', who: ['Grace Lin'], status: 's_done', due: -3, est: 3, actual: 2 },
      ]],
    ],
  },
  {
    name: 'More patient surveys completed', goal: 'Growth and revenue', dept: 'Primary Care', owner: 'Jonah Weiss', sponsor: 'Maya Torres',
    start: -30, goLive: 40, locations: 3, description: 'Raise completed surveys per 100 visits.',
    measures: [['Surveys per 100 visits', '12', '7', '10', 'monthly', 'Jonah Weiss', -5]],
    phases: [
      ['Now', [
        { name: 'QR code on discharge papers', who: ['Omar Haddad'], status: 's_done', due: -10, est: 2, actual: 2 },
        { name: 'Front desk asks at checkout', who: ['Jonah Weiss'], status: 's_doing', due: 14, est: 4 },
      ]],
      ['Next', [{ name: 'Monthly survey review', who: ['Jonah Weiss', 'Elena Petrova'], status: 's_todo', due: 25, est: 2 }]],
    ],
  },
];

async function demoUsers(c: PoolClient) {
  const ids = new Map<string, number>();
  for (const [i, [name, dept, hours]] of PEOPLE.entries()) {
    const email = `${name.toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '')}@${DEMO_DOMAIN}`;
    // An unusable password: demo people can be assigned work but can never sign in.
    const r = await c.query<{ id: number }>(
      `INSERT INTO wm_users (name, email, password_hash, color, role, department, hours_per_week) VALUES ($1, $2, 'demo:no-login', $3, 'member', $4, $5)
       ON CONFLICT (email) DO UPDATE SET department = EXCLUDED.department, hours_per_week = EXCLUDED.hours_per_week RETURNING id`,
      [name, email, PALETTE[i % 11], dept, hours]);
    ids.set(name, r.rows[0].id);
  }
  // The reporting line: Maya runs the company, with department heads under her.
  for (const [who, boss] of REPORTS) await c.query('UPDATE wm_users SET manager_id = $1 WHERE id = $2', [ids.get(boss), ids.get(who)]);
  return ids;
}

/** Adds the demo company. Safe to run again: it replaces the earlier demo workspace. */
export async function loadDemo(actorId: number) {
  const s = await getSettings();
  await tx(async (c) => {
    await c.query('DELETE FROM wm_workspaces WHERE is_demo');
    const merge = <T,>(a: T[], b: T[], key: (x: T) => string) => [...a, ...b.filter((x) => !a.some((y) => key(y) === key(x)))];
    const settings: Record<string, unknown> = {
      goals: merge(s.goals, GOALS, (x) => x), departments: merge(s.departments, DEPTS, (x) => x),
      locations: merge(s.locations, LOCATIONS, (x) => x.name),
    };
    for (const [k, v] of Object.entries(settings)) {
      await c.query('INSERT INTO wm_settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [k, JSON.stringify(v)]);
    }
    const people = await demoUsers(c);
    // Each company goal gets an owner and one number, so the roll-up on Company view has something to show.
    for (const [goal, owner, measure, target, current] of GOAL_DETAILS) {
      const detail = { owner_id: people.get(owner) ?? null, measure, target, current, updated_at: new Date().toISOString() };
      await c.query(`INSERT INTO wm_settings (key, value) VALUES ('goalDetails', jsonb_build_object($1::text, $2::jsonb))
                     ON CONFLICT (key) DO UPDATE SET value = jsonb_build_object($1::text, $2::jsonb) || wm_settings.value`, [goal, JSON.stringify(detail)]);
    }
    const ws = await c.query<{ id: number }>("INSERT INTO wm_workspaces (name, color, position, is_demo) VALUES ($1, $2, (SELECT COALESCE(MAX(position), 0) + 1 FROM wm_workspaces), TRUE) RETURNING id", [DEMO_WORKSPACE, PALETTE[5]]);
    const wsId = ws.rows[0].id;
    const boardIds: number[] = [];

    for (const [pi, p] of PROJECTS.entries()) {
      const person = defaultColumn('person', 'Owner'), status = defaultColumn('status'), date = defaultColumn('date', 'Due date');
      const prio = defaultColumn('priority');
      const est: Column = { ...defaultColumn('numbers', 'Est. hours'), unit: 'h', role: 'estimate' };
      const act: Column = { ...defaultColumn('numbers', 'Actual hours'), unit: 'h', role: 'actual' };
      const columns = [person, status, date, prio, est, act];
      const locations = LOCATIONS.slice(0, p.locations ?? 0).map((l) => l.name);
      const overview: Overview = {
        goal: p.goal, department: p.dept, owner_id: people.get(p.owner) ?? null, sponsor_id: people.get(p.sponsor) ?? null,
        start: day(p.start), go_live: day(p.goLive), locations, score_items: p.scoreItems ?? [],
        scope: locations.length === LOCATIONS.length ? 'company' : locations.length ? 'clinic' : '', regions: [], compliance_goal: 90,
        measures: p.measures.map(([name, target, baseline, current, frequency, who, ago]) => ({
          id: newId('m'), name, target, baseline, current, frequency, source: locations.length && /compliance/i.test(name) ? 'clinics_at_goal' as const : '' as const, owner_id: people.get(who) ?? null,
          updated_at: new Date(Date.now() + ago * 86400000).toISOString(),
        })),
      };
      const b = await c.query<{ id: number }>('INSERT INTO wm_boards (workspace_id, name, description, columns, position, overview) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
        [wsId, p.name, p.description, JSON.stringify(columns), pi + 1, JSON.stringify(overview)]);
      const boardId = b.rows[0].id;
      boardIds.push(boardId);
      let pos = 0;
      for (const [gi, [title, tasks]] of p.phases.entries()) {
        const g = await c.query<{ id: number }>('INSERT INTO wm_groups (board_id, title, color, position) VALUES ($1, $2, $3, $4) RETURNING id', [boardId, title, PALETTE[[3, 4, 0, 1][gi % 4]], gi + 1]);
        for (const [ti, t] of tasks.entries()) {
          const values = {
            [person.id]: t.who.map((w) => people.get(w)).filter(Boolean), [status.id]: t.status, [date.id]: day(t.due),
            [prio.id]: t.prio ?? (['p_med', 'p_low', 'p_high', 'p_med'] as const)[(ti + gi) % 4], [est.id]: t.est, [act.id]: t.actual ?? null,
          };
          const plan = t.handoff ? { to_user: people.get(t.handoff[0]) ?? null, to_team: t.handoff[1], ask: t.handoff[2], due_days: 3 } : null;
          const it = await c.query<{ id: number }>('INSERT INTO wm_items (board_id, group_id, name, values, position, created_by, handoff) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
            [boardId, g.rows[0].id, t.name, JSON.stringify(values), ++pos, actorId, plan ? JSON.stringify(plan) : null]);
          if (plan && t.status === 's_done') {
            // The sending team finished: an open handoff waits on the receiving team.
            const waited = t.due < -5 ? 5 : 2;
            const conf = await c.query<{ id: number }>('INSERT INTO wm_items (board_id, group_id, name, values, position, created_by) VALUES ($1, $2, $3, $4, 0, $5) RETURNING id',
              [boardId, g.rows[0].id, `Confirm: ${plan.ask}`, JSON.stringify({ [person.id]: [plan.to_user], [status.id]: 's_todo', [date.id]: day(3 - waited) }), actorId]);
            await c.query(`INSERT INTO wm_handoffs (board_id, item_id, confirm_item_id, from_user, to_user, from_team, to_team, ask, due, created_at)
                           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW() - make_interval(days => $10))`,
              [boardId, it.rows[0].id, conf.rows[0].id, people.get(t.who[0]), plan.to_user, PEOPLE.find((x) => x[0] === t.who[0])?.[1] ?? p.dept, plan.to_team, plan.ask, day(3 - waited), waited]);
          }
        }
      }
      // Rollout grid: earlier items are further along, and the first regions lead.
      if (locations.length) {
        const items = (await c.query<{ id: number; position: number }>('SELECT id, position FROM wm_items WHERE board_id = $1 AND name NOT LIKE $2 ORDER BY position', [boardId, 'Confirm:%'])).rows;
        for (const [ii, it] of items.entries()) {
          const reach = Math.max(0, Math.round(locations.length * (1 - ii / items.length) * 0.95));
          for (const [li, loc] of locations.entries()) {
            if (li >= reach) continue;
            await c.query('INSERT INTO wm_rollout (item_id, location, state, updated_by) VALUES ($1, $2, $3, $4)', [it.id, loc, (li + ii) % 4 === 0 ? 'done' : 'confirmed', actorId]);
          }
        }
      }
      // Monthly scores for this month and last, so change from last month shows.
      if (p.scoreItems) {
        for (const [back, lift] of [[1, -6], [0, 0]] as const) {
          for (const [li, loc] of locations.entries()) {
            const base = [92, 88, 95, 85, 80, 90, 50, 62, 48, 78, 70, 68][li] + lift;
            for (const [qi, qq] of p.scoreItems.entries()) {
              const yes = (qi * 23 + li * 7) % 100 < base;
              await c.query('INSERT INTO wm_scores (board_id, month, location, question, yes, updated_by) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING', [boardId, month(back), loc, qq, yes, actorId]);
            }
          }
        }
      }
    }
    // A quarterly review is due soon on the longest-running project.
    await c.query("INSERT INTO wm_reviews (board_id, due) VALUES ($1, $2) ON CONFLICT DO NOTHING", [boardIds[1], day(7)]);
    await c.query('INSERT INTO wm_dashboards (workspace_id, name, board_ids, widgets) VALUES ($1, $2, $3, $4)', [wsId, 'Demo overview', boardIds, JSON.stringify([
      { id: newId('w'), type: 'battery', title: 'Overall progress', columnId: 'Status|status' },
      { id: newId('w'), type: 'numbers', title: 'Hours estimated', columnId: 'Est. hours|numbers', aggregate: 'sum' },
      { id: newId('w'), type: 'chart', title: 'Tasks by status', columnId: 'Status|status', chart: 'pie' },
      { id: newId('w'), type: 'chart', title: 'Tasks by priority', columnId: 'Priority|priority', chart: 'bar' },
      { id: newId('w'), type: 'workload', title: 'Workload', columnId: 'Owner|person' },
      { id: newId('w'), type: 'list', title: 'Overdue', filter: 'overdue' },
    ])]);
  });
}

/** Removes the demo workspace and the demo people. Settings lists stay, since people may have started using them. */
export async function removeDemo() {
  await tx(async (c) => {
    await c.query('DELETE FROM wm_workspaces WHERE is_demo');
    await c.query('DELETE FROM wm_users WHERE email LIKE $1', [`%@${DEMO_DOMAIN}`]);
  });
}
