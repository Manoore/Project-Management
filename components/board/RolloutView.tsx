'use client';
import { useEffect, useState } from 'react';
import type { Item, RolloutState } from '@/lib/types';
import { dueDate, itemState, todayISO } from '@/lib/health';
import { clinicTaskRules } from '@/lib/clinic-task';
import { placePlans } from '@/lib/rollout-plan';
import { AvatarStack } from '../cells';
import { FilterBar, locationMatches, useFilters } from '../Filters';
import { Icon } from '../Icon';
import { Modal } from '../Popover';
import { useApp } from '../Shell';
import { shortDate } from '../util';
import type { ViewProps } from './BoardView';
import { PlanDialog, PlanManyDialog } from './PlanDialog';

const NEXT: Record<string, RolloutState | null> = { none: 'done', done: 'confirmed', confirmed: null };

/**
 * Action items down, locations across. A site checks its own cell (open check mark),
 * then its manager confirms it (solid). Past the due date an empty cell turns red.
 */
export function RolloutView({ b, items, openItem }: ViewProps) {
  const { locations: all, user, regionManagers = {}, userById } = useApp();
  const data = b.data!;
  const ov = data.board.overview;
  const [savedPlaces, setPlaces, clearPlaces] = useFilters();
  const [onlyOpen, setOnlyOpen] = useState(false);
  // With clinics in more than one region, "All regions" shows one row per region; the full grid is one click away.
  const [everyClinic, setEveryClinic] = useState(false);
  useEffect(() => { if (localStorage.getItem('planascend.rolloutEveryClinic') === '1') setEveryClinic(true); }, []);
  const pickEveryClinic = (on: boolean) => { setEveryClinic(on); localStorage.setItem('planascend.rolloutEveryClinic', on ? '1' : '0'); };
  // Main tasks whose subtasks are folded away, and the task whose owners and dates are being set.
  const [folded, setFolded] = useState<number[]>([]);
  const [planning, setPlanning] = useState<number | 'many' | null>(null);
  const today = todayISO();
  const regionOf = new Map(all.map((l) => [l.name, l.region || 'Other']));
  const projRegions = [...new Set(ov.locations.map((l) => regionOf.get(l) || 'Other'))].sort();
  // The region and clinic filters are shared with other pages and projects. One this project doesn't
  // reach would hide every column, so it is ignored here rather than carried over.
  const places = {
    ...savedPlaces,
    region: projRegions.includes(savedPlaces.region) ? savedPlaces.region : '',
    location: ov.locations.includes(savedPlaces.location) ? savedPlaces.location : '',
  };
  const cols = ov.locations.filter((l) => locationMatches(l, places, regionOf));
  const marks = new Map(data.rollout.map((r) => [`${r.item_id}|${r.location}`, r.state]));
  const personCol = data.board.columns.find((c) => c.type === 'person');
  const readOnly = user.role === 'viewer';

  if (!ov.locations.length) return <LocationPicker b={b} />;

  // When some tasks are marked "Track at each clinic", only those (and their subtasks) are clinic
  // steps, each at the clinics it is set for; the rest are corporate tasks. With none marked,
  // every task is a clinic step at every clinic.
  const { anyMarked, isClinicTask: clinicTask, appliesAt } = clinicTaskRules(data.items, regionOf);
  const { resolve, own } = placePlans(data.plans, data.items, regionOf);
  const dueAt = (i: Item, clinic: string) => resolve(i.id, { kind: 'clinic', place: clinic }, dueDate(data.board.columns, i)).due;
  const lateAt = (i: Item, clinic: string) => { const due = dueAt(i, clinic); return !!due && due < today && !itemState(data.board.columns, i).done; };
  // A main task with subtasks is done through them, so its row adds them up instead of having its own boxes.
  const kidsOf = (id: number) => data.items.filter((k) => k.parent_id === id && clinicTask(k) && !/^(Confirm|Training): /.test(k.name));
  const isMain = (id: number) => data.items.some((k) => k.parent_id === id);
  const cellStats = (i: Item, clinics: string[]) => {
    let done = 0, confirm = 0, total = 0, late = 0;
    for (const t of isMain(i.id) ? kidsOf(i.id) : [i]) for (const l of clinics) {
      if (!appliesAt(t, l)) continue;
      total++;
      const s = marks.get(`${t.id}|${l}`);
      if (s) done++; else if (lateAt(t, l)) late++;
      if (s === 'done') confirm++;
    }
    return { done, confirm, total, late };
  };
  const rowStats = (i: Item) => cellStats(i, cols);
  // Confirmation and training tasks are follow-ups, not rollout action items.
  const shown = items.filter((i) => clinicTask(i) && !/^(Confirm|Training): /.test(i.name) && (!onlyOpen || rowStats(i).done < rowStats(i).total));

  // Compliance: the share of action steps each clinic has done. A main task with subtasks is
  // counted through its subtasks, so a checklist isn't counted twice.
  // Scored from every task in the project, so a search or filter on the table doesn't change the score.
  const steps = data.items.filter((i) => clinicTask(i) && !/^(Confirm|Training): /.test(i.name) && !data.items.some((k) => k.parent_id === i.id));
  const goal = ov.compliance_goal || 90;
  const score = (l: string) => {
    const mine = steps.filter((i) => appliesAt(i, l));
    if (!mine.length) return null;
    let done = 0, confirmed = 0;
    for (const i of mine) { const s = marks.get(`${i.id}|${l}`); if (s) done++; if (s === 'confirmed') confirmed++; }
    return { pct: Math.round((done / mine.length) * 100), done, confirmed, total: mine.length };
  };
  const scores = new Map(cols.map((l) => [l, score(l)]));
  const band = (pct: number) => (pct >= goal ? 'ok' : pct >= goal - 20 ? 'warn' : 'bad');
  const summary = projRegions.length > 1 && !places.region && !places.location && !everyClinic;
  // Per region: boxes done of all boxes, confirmed, past due, and the average clinic compliance.
  const regionRows = projRegions.map((r) => {
    const clinics = ov.locations.filter((l) => (regionOf.get(l) || 'Other') === r);
    let done = 0, confirmed = 0, total = 0, late = 0;
    for (const i of steps) {
      for (const l of clinics) {
        if (!appliesAt(i, l)) continue;
        total++;
        const s = marks.get(`${i.id}|${l}`);
        if (s) done++; else if (lateAt(i, l)) late++;
        if (s === 'confirmed') confirmed++;
      }
    }
    const sc = clinics.map((l) => score(l)).filter((x): x is NonNullable<typeof x> => !!x);
    const pct = sc.length ? Math.round(sc.reduce((t, x) => t + x.pct, 0) / sc.length) : null;
    return { region: r, clinics: clinics.length, done, confirmed, total, late, pct, manager: regionManagers[r] ? userById.get(regionManagers[r]) : undefined };
  });
  const scored = cols.map((l) => scores.get(l)).filter((x): x is NonNullable<typeof x> => !!x);
  const overall = scored.length ? Math.round(scored.reduce((t, x) => t + x.pct, 0) / scored.length) : null;
  // Looking at one clinic or one region, each row shows the owner and due date that apply there.
  const focus = places.location ? { kind: 'clinic' as const, place: places.location }
    : places.region ? { kind: 'region' as const, place: places.region }
      : projRegions.length === 1 ? { kind: 'region' as const, place: projRegions[0] } : null;
  /** Main tasks in order, each followed by its subtasks. A subtask whose main task isn't listed keeps its place. */
  const inOrder = (rows: Item[]) => {
    const listed = new Set(rows.map((i) => i.id));
    return rows.filter((i) => !i.parent_id || !listed.has(i.parent_id)).flatMap((i) => [i, ...rows.filter((k) => k.parent_id === i.id)]);
  };
  const atGoal = scored.filter((x) => x.pct >= goal).length;

  return (
    <div className="rollout">
      <div className="row gap rollout-bar">
        {projRegions.length > 1 && (
          <div className="seg small rollout-regions" role="group" aria-label="Region">
            <button className={!places.region ? 'on' : ''} aria-pressed={!places.region} onClick={() => setPlaces({ region: '' })}>All regions</button>
            {projRegions.map((r) => {
              const n = ov.locations.filter((l) => (regionOf.get(l) || 'Other') === r).length;
              return <button key={r} className={places.region === r ? 'on' : ''} aria-pressed={places.region === r} onClick={() => setPlaces({ region: r })}>{r} · {n}</button>;
            })}
          </div>
        )}
        <FilterBar show={projRegions.length > 1 ? ['location'] : ['region', 'location']} filters={places} onChange={setPlaces} onClear={clearPlaces} onlyLocations={ov.locations} />
        <label className="row gap-s"><input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} />Only not done</label>
        <span className="rollout-key push">
          <span><b className="rc done">✓</b>Location says done, waiting to confirm</span>
          <span><b className="rc confirmed">✓</b>Confirmed</span>
          <span><b className="rc">–</b>Not done</span>
          <span><b className="rc late">!</b>Past due</span>
        </span>
        {!readOnly && <button className="btn" onClick={() => setPlanning('many')}><Icon name="calendar" />Set owners and dates</button>}
        <LocationPicker b={b} compact />
      </div>
      {overall !== null && cols.length > 0 && (
        <p className="rollout-summary" aria-label="Clinic compliance">
          <strong className={band(overall)}>{overall}% compliance</strong> across {cols.length} {cols.length === 1 ? 'clinic' : 'clinics'} · {atGoal} of {cols.length} at the {goal}% goal · {steps.length} action {steps.length === 1 ? 'step' : 'steps'}{steps.some((i) => cols.some((l) => !appliesAt(i, l))) ? ' (some only at certain clinics)' : ' each'}
        </p>
      )}
      {summary && (
        <>
          <table className="admin-table rollout-regions-table" aria-label="Clinic progress by region">
            <thead><tr><th>Region</th><th>Regional manager</th><th>Clinics</th><th>Boxes done</th><th>Confirmed</th><th>Late</th><th>Compliance</th><th /></tr></thead>
            <tbody>
              {regionRows.map((r) => (
                <tr key={r.region}>
                  <td><strong>{r.region}</strong></td>
                  <td>{r.manager ? r.manager.name : <span className="muted">Not set</span>}</td>
                  <td>{r.clinics}</td>
                  <td className="nowrap"><span className="cc-bar" aria-hidden="true"><span style={{ width: `${r.total ? Math.round((r.done / r.total) * 100) : 0}%` }} /></span> {r.done} of {r.total}</td>
                  <td>{r.confirmed}</td>
                  <td className={r.late ? 'overdue' : 'muted'}>{r.late}</td>
                  <td>{r.pct === null ? <span className="muted">–</span> : <span className={`pct ${band(r.pct)}`}>{r.pct}%</span>}</td>
                  <td className="right"><button className="link-btn" onClick={() => setPlaces({ region: r.region })} aria-label={`Open the ${r.region} grid`}>Open grid</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">One row per region. Open a region to mark its clinics, or <button className="link-btn" onClick={() => pickEveryClinic(true)}>show all {ov.locations.length} clinics in one grid</button>.</p>
        </>
      )}
      {places.region && projRegions.length > 1 && (() => {
        const m = regionManagers[places.region] ? userById.get(regionManagers[places.region]) : undefined;
        return <p className="small muted rollout-region-owner"><strong>{places.region} region</strong> · Regional manager: {m ? m.name : 'not set (Admin, under Clinics)'}</p>;
      })()}
      {!summary && projRegions.length > 1 && !places.region && !places.location && (
        <p className="muted small">Showing every clinic. <button className="link-btn" onClick={() => pickEveryClinic(false)}>Show one row per region</button></p>
      )}
      {!summary && <>
      {cols.length === 0 && <p className="muted">None of this project&apos;s locations match the region or clinic filter. <button className="link-btn" onClick={clearPlaces}>Clear filters</button></p>}
      <div className="rollout-scroll">
        <table className="rollout-grid">
          <thead>
            <tr>
              <th className="sticky">Action step</th><th>Owner</th><th>Due</th><th>Done</th>
              {cols.map((l) => <th key={l} className="loc" title={`${l}${regionOf.get(l) ? ` · ${regionOf.get(l)}` : ''}`}><span>{l}</span></th>)}
            </tr>
          </thead>
          <tbody>
            {data.groups.map((g) => {
              const rows = inOrder(shown.filter((i) => i.group_id === g.id));
              if (!rows.length) return null;
              return [
                <tr key={`g${g.id}`} className="rollout-group"><td colSpan={4 + cols.length} style={{ color: g.color }}>{g.title}</td></tr>,
                ...rows.filter((i) => !(i.parent_id && folded.includes(i.parent_id) && rows.some((x) => x.id === i.parent_id))).map((i) => {
                  const taskDue = dueDate(data.board.columns, i);
                  const here = focus && resolve(i.id, focus, taskDue);
                  const due = here ? here.due : taskDue;
                  const late = !!due && due < today && !itemState(data.board.columns, i).done;
                  const st = rowStats(i);
                  const main = isMain(i.id), kidRows = main ? rows.filter((k) => k.parent_id === i.id).length : 0;
                  const parent = i.parent_id ? data.items.find((x) => x.id === i.parent_id) : undefined;
                  // Everyone set as owner at the places shown; without one, the people on the task.
                  const owners = [...new Set(focus ? [here?.owner] : cols.filter((l) => appliesAt(i, l)).map((l) => resolve(i.id, { kind: 'clinic', place: l }, taskDue).owner))].filter((x): x is number => !!x);
                  const people = owners.length ? owners : (personCol && (i.values[personCol.id] as number[] | null)) || [];
                  // Without a region or clinic picked, say when the date depends on where.
                  const varies = !focus && new Set(cols.filter((l) => appliesAt(i, l)).map((l) => dueAt(i, l))).size > 1;
                  const when = varies ? 'By place' : due ? shortDate(due) : 'Set';
                  return (
                    <tr key={i.id} className={main ? 'rollout-main' : parent ? 'rollout-sub' : undefined}>
                      <td className="sticky">
                        <div className="rollout-name">
                          {kidRows > 0 && <button className="icon-btn" aria-expanded={!folded.includes(i.id)} aria-label={`Subtasks of ${i.name}`}
                            onClick={() => setFolded((f) => (f.includes(i.id) ? f.filter((x) => x !== i.id) : [...f, i.id]))}><Icon name={folded.includes(i.id) ? 'chevron' : 'down'} size={13} /></button>}
                          <span><button className="link-plain" onClick={() => openItem(i.id)}>{i.name}</button>
                            {main && <span className="muted small block">{kidsOf(i.id).length} {kidsOf(i.id).length === 1 ? 'subtask' : 'subtasks'}</span>}
                            {parent && !rows.some((x) => x.id === parent.id) && <span className="muted small block">Subtask of {parent.name}</span>}</span>
                        </div>
                      </td>
                      <td><AvatarStack ids={people} size={22} /></td>
                      <td className="small">{readOnly ? <span className={late ? 'overdue' : 'muted'}>{when === 'Set' ? '' : when}</span>
                        : <button className={`plan-btn ${late && !varies ? 'overdue' : ''}`} aria-label={`Owners and dates by region: ${i.name}`} title="Set the owner and due date for each region or clinic" onClick={() => setPlanning(i.id)}>{when}</button>}</td>
                      <td className="small nowrap"><strong>{st.done} of {st.total}</strong>{st.confirm > 0 && <span className="muted block">{st.confirm} to confirm</span>}</td>
                      {cols.map((l) => {
                        if (!appliesAt(i, l)) return <td key={l} className="center"><span className="rc na" aria-label={`${i.name} at ${l}: not for this clinic`} title="Not for this clinic" /></td>;
                        if (main) {
                          const n = cellStats(i, [l]);
                          return <td key={l} className="center"><span className={`rc-sum ${n.total && n.done === n.total ? 'full' : n.late ? 'late' : ''}`} aria-label={`${i.name} at ${l}: ${n.done} of ${n.total} subtasks done${n.late ? `, ${n.late} past due` : ''}`}>{n.total ? `${n.done}/${n.total}` : ''}</span></td>;
                        }
                        const s = marks.get(`${i.id}|${l}`) ?? 'none';
                        const at = resolve(i.id, { kind: 'clinic', place: l }, taskDue);
                        const late = lateAt(i, l);
                        const special = own(i.id, 'clinic', l) ?? (parent && own(parent.id, 'clinic', l));
                        const plan = [at.owner && `Owner: ${userById.get(at.owner)?.name ?? 'Former member'}`, at.due && `Due ${shortDate(at.due)}`].filter(Boolean).join(', ');
                        const cls = s === 'none' ? (late ? 'late' : '') : s;
                        const label = `${i.name} at ${l}: ${s === 'none' ? (late ? 'past due' : 'not done') : s === 'done' ? 'done, waiting to confirm' : 'confirmed'}`;
                        return (
                          <td key={l} className="center">
                            <button className={`rc ${cls} ${special ? 'special' : ''}`} disabled={readOnly} aria-label={label}
                              title={`${label}.${plan ? ` ${plan}.` : ''}${special ? ' Set just for this clinic.' : ''}${readOnly ? '' : ` Click to ${s === 'none' ? 'mark done' : s === 'done' ? 'confirm' : 'clear'}.`}`}
                              onClick={() => b.setRollout(i.id, l, NEXT[s])}>
                              {s === 'none' ? (late ? '!' : '–') : '✓'}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                }),
              ];
            })}
          </tbody>
          {overall !== null && cols.length > 0 && (
            <tfoot>
              <tr className="rollout-score">
                <td className="sticky">Compliance at each clinic</td><td /><td /><td className="small nowrap"><strong>{overall}%</strong></td>
                {cols.map((l) => {
                  const sc = scores.get(l);
                  if (!sc) return <td key={l} className="center muted">–</td>;
                  return (
                    <td key={l} className="center">
                      <span className={`pct ${band(sc.pct)}`} title={`${l}: ${sc.done} of ${sc.total} steps done, ${sc.confirmed} confirmed`} aria-label={`${l} compliance ${sc.pct}%`}>{sc.pct}</span>
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      </>}
      {planning === 'many' && <PlanManyDialog b={b} start={focus} onClose={() => setPlanning(null)} />}
      {typeof planning === 'number' && data.items.some((i) => i.id === planning) && <PlanDialog b={b} item={data.items.find((i) => i.id === planning)!} onClose={() => setPlanning(null)} />}
      <p className="muted small">Main tasks with subtasks are bold, and show how many of their subtasks each clinic has done. A dot on a cell means that clinic has its own owner or due date.</p>
      <p className="muted small">Click a cell once when a location has done it, and again when its manager confirms it. A third click clears it. A clinic&apos;s compliance is the share of action steps it has done; the goal is set on the Overview.</p>
      <p className="muted small">{anyMarked
        ? 'Only tasks marked "Track at each clinic" are shown and scored here. The rest are corporate tasks and stay on the Table.'
        : 'Every task shows here. To keep corporate tasks in the same project, open each clinic task and turn on "Track at each clinic"; then only those show here.'}</p>
    </div>
  );
}

/** Picks which of the company's locations this project reaches. */
export function LocationPicker({ b, compact }: { b: ViewProps['b']; compact?: boolean }) {
  const { locations: all, user } = useApp();
  const ov = b.data!.board.overview;
  const [open, setOpen] = useState(!compact);
  const [sel, setSel] = useState<string[]>(ov.locations);
  const regions = [...new Set(all.map((l) => l.region || 'Other'))];
  const button = <button className="btn" onClick={() => { setSel(ov.locations); setOpen(true); }}><Icon name="filter" />Locations ({ov.locations.length})</button>;
  if (compact && !open) return button;
  const toggle = (names: string[], on: boolean) => setSel(on ? [...new Set([...sel, ...names])] : sel.filter((x) => !names.includes(x)));
  const body = (
    <div className={compact ? 'loc-picker' : 'loc-picker empty-view'}>
      {!compact && <><Icon name="target" size={28} /><h3>Which clinics does this project reach?</h3>
        <p className="muted">Pick them once. The grid then shows each action step across every clinic, so sites can check off their own column.</p></>}
      {all.length === 0 ? (
        <p className="muted">{user.role === 'admin' ? <>No locations yet. Add them in <a href="/admin?tab=lists">Admin → Dropdown lists → Locations</a>.</> : 'No locations yet. Ask an admin to add them.'}</p>
      ) : (
        <>
          <div className="loc-regions">
            {regions.map((r) => {
              const names = all.filter((l) => (l.region || 'Other') === r).map((l) => l.name);
              const allOn = names.every((n) => sel.includes(n));
              return (
                <fieldset key={r}>
                  <legend><label className="row gap-s"><input type="checkbox" checked={allOn} onChange={(e) => toggle(names, e.target.checked)} />{r}</label></legend>
                  {names.map((n) => <label key={n} className="row gap-s"><input type="checkbox" checked={sel.includes(n)} onChange={(e) => toggle([n], e.target.checked)} />{n}</label>)}
                </fieldset>
              );
            })}
          </div>
          <div className="row gap">
            <span className="muted small grow">{sel.length} selected</span>
            {compact && <button className="btn" onClick={() => setOpen(false)}>Cancel</button>}
            <button className="btn primary" disabled={user.role === 'viewer'} onClick={async () => { await b.saveOverview({ scope: 'clinic', locations: all.map((l) => l.name).filter((n) => sel.includes(n)) }); setOpen(false); }}>Save locations</button>
          </div>
        </>
      )}
    </div>
  );
  if (!compact) return body;
  return <>{button}<Modal title="Clinics in this project" onClose={() => setOpen(false)} wide>{body}</Modal></>;
}
