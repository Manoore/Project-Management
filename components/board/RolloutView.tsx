'use client';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Item, PlanPlace, RolloutState } from '@/lib/types';
import { dueDate, itemState, todayISO } from '@/lib/health';
import { clinicTaskRules } from '@/lib/clinic-task';
import { placePlans } from '@/lib/rollout-plan';
import { Avatar, AvatarStack } from '../cells';
import { FilterBar, locationMatches, useFilters } from '../Filters';
import { Icon } from '../Icon';
import { Modal } from '../Popover';
import { useApp } from '../Shell';
import { shortDate } from '../util';
import type { ViewProps } from './BoardView';
import { ColumnResizer, useSavedWidth } from './ColumnResizer';
import { PlanDialog, PlanManyDialog, PlanPopover, TaskPopover, usualOwner } from './PlanDialog';

const OPEN_KEY = 'planascend.rolloutOpenRegions';
const CLOSED_KEY = 'planascend.rolloutClosedRegions';

/** Scrolls the grid sideways when a region's clinics would open past its right edge. */
function showClinics(head: HTMLElement) {
  const th = head.closest('th')!, box = head.closest('.rollout-scroll')!;
  const name = box.querySelector('th.sticky')!;
  requestAnimationFrame(() => {
    if (th.getBoundingClientRect().right + 2 * th.offsetWidth < box.getBoundingClientRect().right) return;
    box.scrollBy({ left: th.getBoundingClientRect().left - name.getBoundingClientRect().right, behavior: 'smooth' });
  });
}

const NEXT: Record<string, RolloutState | null> = { none: 'done', done: 'confirmed', confirmed: null };

/**
 * Action items down, locations across. A site checks its own cell (open check mark),
 * then its manager confirms it (solid). Past the due date an empty cell turns red.
 */
export function RolloutView({ b, items, openItem }: ViewProps) {
  const app = useApp();
  const { locations: all, user, regionManagers = {}, userById } = app;
  const data = b.data!;
  const ov = data.board.overview;
  const [savedPlaces, setPlaces, clearPlaces] = useFilters();
  const [onlyOpen, setOnlyOpen] = useState(false);
  // Regions opened into their clinics. The rest stay one column each, so a company-wide grid fits the screen.
  const [opened, setOpened] = useState<string[]>([]);
  useEffect(() => { try { setOpened(JSON.parse(localStorage.getItem(OPEN_KEY) || '[]')); } catch { /* start with every region closed */ } }, []);
  const openRegions = (next: string[]) => { setOpened(next); localStorage.setItem(OPEN_KEY, JSON.stringify(next)); };
  // A region shown on its own starts open instead, until it is closed.
  const [closed, setClosed] = useState<string[]>([]);
  useEffect(() => { try { setClosed(JSON.parse(localStorage.getItem(CLOSED_KEY) || '[]')); } catch { /* start open */ } }, []);
  const [tasking, setTasking] = useState<{ item: number; anchor: HTMLElement } | null>(null);
  const [placing, setPlacing] = useState<{ item: number; at: PlanPlace; anchor: HTMLElement } | null>(null);
  // Main tasks whose subtasks are folded away, and the task whose owners and dates are being set.
  const [folded, setFolded] = useState<number[]>([]);
  const gridRef = useRef<HTMLDivElement>(null);
  const [stepWidth, setStepWidth] = useSavedWidth('planascend.rolloutStepWidth');
  const [planning, setPlanning] = useState<number | 'many' | PlanPlace | null>(null);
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
  const { anyMarked, isClinicTask: clinicTask, appliesAt, byLead } = clinicTaskRules(data.items, regionOf);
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
  // One column per region, followed by its clinics when it is open. One clinic picked in the filter shows alone.
  const regions = projRegions.map((region) => ({ region, clinics: cols.filter((l) => (regionOf.get(l) || 'Other') === region) })).filter((r) => r.clinics.length);
  const alone = regions.length === 1;
  const isOpen = (region: string) => !!places.location || (alone ? !closed.includes(region) : opened.includes(region));
  const toggleRegion = (region: string) => {
    const flip = (list: string[]) => (list.includes(region) ? list.filter((x) => x !== region) : [...list, region]);
    if (!alone) { openRegions(flip(opened)); return; }
    const next = flip(closed);
    setClosed(next);
    localStorage.setItem(CLOSED_KEY, JSON.stringify(next));
  };
  const columns: { at: PlanPlace; region: string; clinics: string[] }[] = regions.flatMap(({ region, clinics }) => [
    ...(places.location ? [] : [{ at: { kind: 'region' as const, place: region }, region, clinics }]),
    ...(isOpen(region) ? clinics.map((l) => ({ at: { kind: 'clinic' as const, place: l }, region, clinics: [l] })) : []),
  ]);
  /** A region's boxes and the average compliance of its clinics. */
  const regionStats = (clinics: string[]) => {
    const t = { done: 0, total: 0, late: 0 };
    for (const i of steps) { const c = cellStats(i, clinics); t.done += c.done; t.total += c.total; t.late += c.late; }
    const sc = clinics.map((l) => score(l)).filter((x): x is NonNullable<typeof x> => !!x);
    return { ...t, pct: sc.length ? Math.round(sc.reduce((n, x) => n + x.pct, 0) / sc.length) : null };
  };
  const scored = cols.map((l) => scores.get(l)).filter((x): x is NonNullable<typeof x> => !!x);
  const overall = scored.length ? Math.round(scored.reduce((t, x) => t + x.pct, 0) / scored.length) : null;
  // The region or clinic being looked at, to start "Set owners and dates" with.
  const focus = places.location ? { kind: 'clinic' as const, place: places.location }
    : places.region ? { kind: 'region' as const, place: places.region }
      : projRegions.length === 1 ? { kind: 'region' as const, place: projRegions[0] } : null;
  /** Main tasks in order, each followed by its subtasks. A subtask whose main task isn't listed keeps its place. */
  const inOrder = (rows: Item[]) => {
    const listed = new Set(rows.map((i) => i.id));
    return rows.filter((i) => !i.parent_id || !listed.has(i.parent_id)).flatMap((i) => [i, ...rows.filter((k) => k.parent_id === i.id)]);
  };
  const assignAll = (at: PlanPlace) => !readOnly && (
    <button className="link-btn assign-all" aria-label={`Assign all tasks at ${at.place}`} title={`Set the owner and due date of every task and subtask at ${at.place}`} onClick={() => setPlanning(at)}>Assign all</button>
  );
  const atGoal = scored.filter((x) => x.pct >= goal).length;

  return (
    <div className="rollout">
      <div className="row gap rollout-bar">
        <FilterBar show={['region', 'location']} filters={places} onChange={setPlaces} onClear={clearPlaces} onlyLocations={ov.locations} />
        {regions.length > 1 && (regions.every((r) => isOpen(r.region))
          ? <button className="btn" onClick={() => openRegions([])}>Close all regions</button>
          : <button className="btn" onClick={() => openRegions(projRegions)}>Open all regions</button>)}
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
      {cols.length === 0 && <p className="muted">None of this project&apos;s locations match the region or clinic filter. <button className="link-btn" onClick={clearPlaces}>Clear filters</button></p>}
      <div className="rollout-scroll" ref={gridRef} style={{ '--step-w': stepWidth ? `${stepWidth}px` : undefined } as CSSProperties}>
        <table className="rollout-grid">
          <thead>
            <tr>
              <th className="sticky">Action step<ColumnResizer label="action steps" name="--step-w" box={gridRef} texts=".rollout-name .link-plain" pad={16} min={160} width={stepWidth} save={setStepWidth} /></th><th>Task owner</th><th>Task due</th><th>Done</th>
              {columns.map(({ at, region, clinics }) => {
                if (at.kind === 'clinic') return <th key={`c${at.place}`} className="loc" title={`${at.place} · ${region}`}>{at.place}{assignAll(at)}</th>;
                const t = regionStats(clinics), manager = regionManagers[region] ? userById.get(regionManagers[region])?.name : undefined;
                const inside = <><strong><Icon name={isOpen(region) ? 'down' : 'chevron'} size={13} />{region}</strong>
                  <span>{clinics.length} {clinics.length === 1 ? 'clinic' : 'clinics'}{t.pct !== null && <> · <b className={`pct ${band(t.pct)}`}>{t.pct}%</b></>}</span>
                  {t.late > 0 && <span className="overdue">{t.late} late</span>}
                  <span>{manager ?? 'No regional manager'}</span></>;
                const title = `${region} region: ${t.done} of ${t.total} boxes done, ${t.late} late. Regional manager: ${manager ?? 'not set (Admin, under Clinics)'}`;
                return (
                  <th key={`r${region}`} className="reg" title={title}>
                    <button className="reg-head" aria-expanded={isOpen(region)} aria-label={`Clinics in ${region}`} onClick={(e) => { if (!isOpen(region)) showClinics(e.currentTarget); toggleRegion(region); }}>{inside}</button>
                    {assignAll(at)}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {data.groups.map((g) => {
              const rows = inOrder(shown.filter((i) => i.group_id === g.id));
              if (!rows.length) return null;
              return [
                <tr key={`g${g.id}`} className="rollout-group"><td colSpan={4 + columns.length} style={{ color: g.color }}><span>{g.title}</span></td></tr>,
                ...rows.filter((i) => !(i.parent_id && folded.includes(i.parent_id) && rows.some((x) => x.id === i.parent_id))).map((i) => {
                  const taskDue = dueDate(data.board.columns, i);
                  const due = taskDue;
                  const late = !!due && due < today && !itemState(data.board.columns, i).done;
                  const st = rowStats(i);
                  const main = isMain(i.id), kidRows = main ? rows.filter((k) => k.parent_id === i.id).length : 0;
                  const parent = i.parent_id ? data.items.find((x) => x.id === i.parent_id) : undefined;
                  const people = (personCol && (i.values[personCol.id] as number[] | null)) || [];
                  const when = due ? shortDate(due) : 'Set';
                  // Who does it at a place and by when, under its box. Click to change it there.
                  const planChip = (at: PlanPlace, clinics: string[]) => {
                    const { owner, due: by } = resolve(i.id, at, taskDue);
                    const usual = anyMarked && !owner ? usualOwner(app, byLead(i), at, at.kind === 'region' ? at.place : regionOf.get(at.place) || 'Other').id : null;
                    const who = owner ?? usual;
                    const isLate = !!by && by < today && !itemState(data.board.columns, i).done && cellStats(i, clinics).done < cellStats(i, clinics).total;
                    const differ = at.kind === 'region' ? clinics.filter((l) => own(i.id, 'clinic', l)).length : 0;
                    const name = who ? userById.get(who)?.name ?? 'Former member' : 'nobody yet';
                    const label = `Owner and due date for ${i.name} at ${at.place}: ${name}, ${by ? shortDate(by) : 'no date'}`;
                    const inside = <><span className={owner ? '' : 'usual'}><Avatar user={who ? userById.get(who) : undefined} size={20} /></span>
                      <span className="place-who"><span>{who ? name.split(' ')[0] : 'Assign'}</span><span className={isLate ? 'overdue' : ''}>{by ? shortDate(by) : 'No date'}</span></span></>;
                    return <>
                      {readOnly ? <span className="place-plan" title={label}>{inside}</span>
                        : <button className="place-plan" aria-label={label} title={`${label}. Click to change.`} onClick={(e) => setPlacing({ item: i.id, at, anchor: e.currentTarget })}>{inside}</button>}
                      {differ > 0 && <span className="muted tiny-note">{differ} {differ === 1 ? 'clinic differs' : 'clinics differ'}</span>}
                    </>;
                  };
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
                      <td>{readOnly ? <AvatarStack ids={people} size={22} />
                        : <button className="task-owner" aria-label={`Task owner: ${i.name}`} title="Assign the task" onClick={(e) => setTasking({ item: i.id, anchor: e.currentTarget })}>{people.length ? <AvatarStack ids={people} size={22} /> : 'Assign'}</button>}</td>
                      <td className="small">{readOnly ? <span className={late ? 'overdue' : 'muted'}>{when === 'Set' ? '' : when}</span>
                        : <button className={`plan-btn ${late ? 'overdue' : ''}`} aria-label={`Task due date: ${i.name}`} title="Change the due date" onClick={(e) => setTasking({ item: i.id, anchor: e.currentTarget })}>{when}</button>}</td>
                      <td className="small nowrap"><strong>{st.done} of {st.total}</strong>{st.confirm > 0 && <span className="muted block">{st.confirm} to confirm</span>}</td>
                      {columns.map(({ at: place, clinics }) => {
                        const l = place.place;
                        if (place.kind === 'region') {
                          const here = clinics.filter((c) => appliesAt(i, c));
                          if (!here.length) return <td key={`r${l}`} className="center reg"><span className="rc na" aria-label={`${i.name} in ${l}: not for this region`} title="Not for this region" /></td>;
                          const n = cellStats(i, here);
                          return <td key={`r${l}`} className="center reg"><span className={`rc-sum ${n.total && n.done === n.total ? 'full' : n.late ? 'late' : ''}`} aria-label={`${i.name} in ${l}: ${n.done} of ${n.total} done${n.late ? `, ${n.late} past due` : ''}`}>{n.done}/{n.total}</span>{planChip(place, here)}</td>;
                        }
                        if (!appliesAt(i, l)) return <td key={l} className="center"><span className="rc na" aria-label={`${i.name} at ${l}: not for this clinic`} title="Not for this clinic" /></td>;
                        if (main) {
                          const n = cellStats(i, [l]);
                          return <td key={l} className="center"><span className={`rc-sum ${n.total && n.done === n.total ? 'full' : n.late ? 'late' : ''}`} aria-label={`${i.name} at ${l}: ${n.done} of ${n.total} subtasks done${n.late ? `, ${n.late} past due` : ''}`}>{n.total ? `${n.done}/${n.total}` : ''}</span>{planChip(place, [l])}</td>;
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
                            {planChip(place, [l])}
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
                {columns.map(({ at, clinics }) => {
                  const l = at.place;
                  if (at.kind === 'region') { const { pct } = regionStats(clinics); return <td key={`r${l}`} className="center reg">{pct === null ? <span className="muted">–</span> : <span className={`pct ${band(pct)}`} aria-label={`${l} region compliance ${pct}%`}>{pct}</span>}</td>; }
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
      {(planning === 'many' || (planning && typeof planning === 'object')) && <PlanManyDialog b={b} start={planning === 'many' ? focus : planning} onClose={() => setPlanning(null)} />}
      {typeof planning === 'number' && data.items.some((i) => i.id === planning) && <PlanDialog b={b} item={data.items.find((i) => i.id === planning)!} onClose={() => setPlanning(null)} />}
      {tasking && data.items.some((i) => i.id === tasking.item) && <TaskPopover b={b} item={data.items.find((i) => i.id === tasking.item)!} anchor={tasking.anchor} onClose={() => setTasking(null)}
        byRegion={() => { setPlanning(tasking.item); setTasking(null); }} />}
      {placing && data.items.some((i) => i.id === placing.item) && <PlanPopover b={b} item={data.items.find((i) => i.id === placing.item)!} at={placing.at} anchor={placing.anchor} onClose={() => setPlacing(null)} />}
      <p className="muted small">Click a region at the top to open its clinics, and again to close them. Under each box is who does it there and by when; click it to change them. Setting a region sets all its clinics, except ones with their own, and setting a main task sets its subtasks. Assign all sets every task and subtask of a region or clinic at once.</p>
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
