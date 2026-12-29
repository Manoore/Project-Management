'use client';
import { Fragment, useState } from 'react';
import type { Item, PlanPlace } from '@/lib/types';
import { clinicTaskRules } from '@/lib/clinic-task';
import { dueDate, dueSource, setDue as withDue } from '@/lib/health';
import { placePlans } from '@/lib/rollout-plan';
import { toast } from '../api';
import { Avatar } from '../cells';
import { Icon } from '../Icon';
import { Modal, Popover } from '../Popover';
import { useApp } from '../Shell';
import { shortDate } from '../util';
import type { BoardApi } from './useBoard';

const FOLLOW_UP = /^(Confirm|Training): /;

/** The project's clinics by region, and which tasks each one does. */
function usePlaces(b: BoardApi) {
  const { locations } = useApp();
  const data = b.data!;
  const regionOf = new Map(locations.map((l) => [l.name, l.region || 'Other']));
  const clinics = data.board.overview.locations;
  const regions = [...new Set(clinics.map((l) => regionOf.get(l) || 'Other'))].sort();
  const clinicsIn = (r: string) => clinics.filter((l) => (regionOf.get(l) || 'Other') === r);
  return { data, regionOf, clinics, regions, clinicsIn, rules: clinicTaskRules(data.items, regionOf), plans: placePlans(data.plans, data.items, regionOf) };
}

/** Who does a clinic task at a place when no owner is set there: the clinic's lead or the regional manager. */
export function usualOwner({ locations, regionManagers = {}, userById }: Pick<ReturnType<typeof useApp>, 'locations' | 'regionManagers' | 'userById'>, byLead: boolean, at: PlanPlace, region: string) {
  const nameOf = (id: number) => userById.get(id)?.name ?? 'Former member';
  if (byLead && at.kind === 'region') return { id: null, text: 'Each clinic’s lead' };
  const lead = byLead ? locations.find((l) => l.name === at.place)?.lead_id : null;
  if (lead) return { id: lead, text: `Clinic lead: ${nameOf(lead)}` };
  const manager = regionManagers[region];
  return manager ? { id: manager, text: `Regional manager: ${nameOf(manager)}` } : { id: null, text: 'Regional manager' };
}

/** The clinic subtasks that are assigned along with a main task. */
const subtasksOf = (b: BoardApi, item: Item, rules: ReturnType<typeof clinicTaskRules>) =>
  b.data!.items.filter((k) => k.parent_id === item.id && rules.isClinicTask(k) && !FOLLOW_UP.test(k.name));
const alsoSubtasks = (n: number) => (n ? ` Also sets ${n === 1 ? 'its subtask' : `its ${n} subtasks`}.` : '');

/** The owner choice and due date of one task at one place. Saves as you go. */
function usePlanFields(b: BoardApi, item: Item) {
  const app = useApp();
  const { data, regionOf, rules, plans } = usePlaces(b);
  const readOnly = app.user.role === 'viewer';
  const taskDue = dueDate(data.board.columns, item);
  // Setting a main task sets its subtasks too, over anything they had there. One subtask is changed from its own row.
  const ids = [item.id, ...subtasksOf(b, item, rules).map((k) => k.id)];
  return (at: PlanPlace) => {
    const set = plans.own(item.id, at.kind, at.place);
    const follows = plans.resolve(item.id, at, taskDue, true);
    const label = at.kind === 'region' ? `${at.place} region` : at.place;
    // A subtask can also follow its main task at this same clinic.
    const fromRegion = at.kind === 'clinic' && (!item.parent_id || !!plans.own(item.id, 'region', regionOf.get(at.place) || 'Other')?.owner_id);
    const usual = usualOwner(app, rules.byLead(item), at, at.kind === 'region' ? at.place : regionOf.get(at.place) || 'Other').text;
    return {
      owner: <select aria-label={`Owner for ${label}`} disabled={readOnly} className={set?.owner_id ? '' : 'muted'} value={set?.owner_id ?? ''} onChange={(e) => b.setPlan(ids, [at], { owner_id: Number(e.target.value) || null })}>
        <option value="">{follows.owner ? `Same as ${fromRegion ? 'region' : 'main task'}: ${app.userById.get(follows.owner)?.name ?? 'Former member'}` : usual}</option>
        {app.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
      </select>,
      due: <><DateBox label={`Due date for ${label}`} disabled={readOnly} value={set?.due ?? ''} onSave={(due) => b.setPlan(ids, [at], { due })} />
        {!set?.due && <span className="muted small block">{follows.due ? `Now ${shortDate(follows.due)}` : 'No date yet'}</span>}</>,
    };
  };
}

/** Changes the owner and due date of one task at one region or clinic, right from its cell. */
export function PlanPopover({ b, item, at, anchor, onClose }: { b: BoardApi; item: Item; at: PlanPlace; anchor: HTMLElement; onClose: () => void }) {
  const fields = usePlanFields(b, item)(at);
  const { rules } = usePlaces(b);
  return (
    <Popover anchor={anchor} onClose={onClose} width={290} align="center">
      <div className="plan-many plan-pop">
        <p><strong>{at.kind === 'region' ? `${at.place} region` : at.place}</strong><span className="muted small block">{item.name}</span></p>
        <label>Owner{fields.owner}</label>
        <label>Due date{fields.due}</label>
        <p className="muted small">{at.kind === 'region' ? 'For every clinic in the region, except ones with their own.' : 'Just for this clinic. Clear them to follow its region.'}{alsoSubtasks(subtasksOf(b, item, rules).length)}</p>
        <button className="btn primary" onClick={onClose}>Done</button>
      </div>
    </Popover>
  );
}

/** Changes a task's own people and due date from the Rollout grid, and its subtasks' along with them. */
export function TaskPopover({ b, item, anchor, onClose, byRegion }: { b: BoardApi; item: Item; anchor: HTMLElement; onClose: () => void; byRegion: () => void }) {
  const { users } = useApp();
  const { columns } = b.data!.board;
  const person = columns.find((c) => c.type === 'person'), hasDate = !!dueSource(columns, item);
  const peopleOf = (i: Item) => (person && (i.values[person.id] as number[] | null)) || [];
  const dueOf = (i: Item) => dueDate(columns, i) ?? '';
  const kids = b.data!.items.filter((k) => k.parent_id === item.id && !FOLLOW_UP.test(k.name));
  const [people, setPeople] = useState(peopleOf(item));
  const [due, setDue] = useState(dueOf(item));
  const [withKids, setWithKids] = useState(true);
  const [find, setFind] = useState('');
  const [busy, setBusy] = useState(false);
  const same = (a: number[], z: number[]) => a.length === z.length && a.every((x) => z.includes(x));
  const newPeople = !same(people, peopleOf(item)), newDue = due !== dueOf(item);
  const targets = [item, ...(withKids ? kids : [])];
  // With nothing changed on the task itself, saving can still bring its subtasks in line with it.
  const setsPeople = !!person && (newPeople || (!newDue && people.length > 0)), setsDue = hasDate && (newDue || (!newPeople && !!due));
  const differ = targets.slice(1).filter((k) => (setsPeople && peopleOf(k).length > 0 && !same(peopleOf(k), people)) || (setsDue && dueOf(k) && dueOf(k) !== due)).length;
  const work = targets.some((t) => (setsPeople && !same(peopleOf(t), people)) || (setsDue && dueOf(t) !== due));
  const save = async () => {
    setBusy(true);
    let ok = true;
    const some = setsPeople && people.length > 0;
    for (const t of targets) {
      const values = { ...(setsDue && dueOf(t) !== due && withDue(columns, t, due || null)), ...(setsPeople && !some && peopleOf(t).length > 0 && { [person.id]: [] }) };
      if (Object.keys(values).length && !(await b.updateItem(t.id, { values }))) ok = false;
    }
    if (some && !(await b.assignItems(targets.map((t) => t.id), person.id, people, true))) ok = false;
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Popover anchor={anchor} onClose={onClose} width={300}>
      <div className="plan-many plan-pop">
        <p><strong>Task owner and due date</strong><span className="muted small block">{item.name}</span></p>
        {person ? <div className="person-picker">
          <input placeholder="Search people" aria-label="Search people" value={find} onChange={(e) => setFind(e.target.value)} />
          <div className="person-picker task-people">
            {[...users].sort((a, z) => Number(peopleOf(item).includes(z.id)) - Number(peopleOf(item).includes(a.id))).filter((u) => u.name.toLowerCase().includes(find.trim().toLowerCase())).map((u) => {
              const on = people.includes(u.id);
              return <button key={u.id} type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={() => setPeople(on ? people.filter((x) => x !== u.id) : [...people, u.id])}>
                <Avatar user={u} size={24} /><span>{u.name}</span>{on && <Icon name="check" size={14} />}</button>;
            })}
          </div>
        </div> : <p className="muted small">This project has no Person column. Add one on the Table to give tasks an owner.</p>}
        {hasDate && <label>Due date<input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>}
        {kids.length > 0 && <label className="row gap-s task-kids"><input type="checkbox" checked={withKids} onChange={(e) => setWithKids(e.target.checked)} />Also set {kids.length === 1 ? 'its subtask' : `its ${kids.length} subtasks`}</label>}
        {differ > 0 && <p className="muted small">{differ} {differ === 1 ? 'subtask has' : 'subtasks have'} a different owner or date, which will be replaced.</p>}
        <button type="button" className="link-btn small" onClick={byRegion}>Set owners and dates by region…</button>
        <div className="row gap"><span className="grow" /><button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy || !work || (!!due && due < '2000-01-01')} onClick={save}>{busy ? 'Saving…' : 'Save'}</button></div>
      </div>
    </Popover>
  );
}

/** One task's owner and due date at each region, with each region's clinics folded under it. Saves as you go. */
export function PlanDialog({ b, item, onClose }: { b: BoardApi; item: Item; onClose: () => void }) {
  const { data, regions, clinicsIn, rules, plans } = usePlaces(b);
  const fieldsAt = usePlanFields(b, item);
  const [open, setOpen] = useState<string[]>([]);
  const taskDue = dueDate(data.board.columns, item);
  const row = (at: PlanPlace, toggle?: { n: number; own: number }) => {
    const fields = fieldsAt(at);
    return (
      <tr className={at.kind === 'clinic' ? 'plan-clinic' : undefined}>
        <td>{toggle ? (
          <button className="plan-region" aria-expanded={open.includes(at.place)} aria-label={`Clinics in ${at.place}`} onClick={() => setOpen((o) => (o.includes(at.place) ? o.filter((x) => x !== at.place) : [...o, at.place]))}>
            <Icon name={open.includes(at.place) ? 'down' : 'chevron'} size={13} /><span><strong>{at.place}</strong><span className="muted small block">{toggle.n} {toggle.n === 1 ? 'clinic' : 'clinics'}{toggle.own ? `, ${toggle.own} with its own` : ''}</span></span>
          </button>) : at.place}</td>
        <td>{fields.owner}</td>
        <td>{fields.due}</td>
      </tr>
    );
  };
  return (
    <Modal title="Owner and due date by region" onClose={onClose} wide>
      <p><strong>{item.name}</strong>{taskDue && <span className="muted"> · Task due {shortDate(taskDue)}</span>}</p>
      <p className="muted small">Every clinic follows its region. Open a region to give one clinic its own owner or date.{alsoSubtasks(subtasksOf(b, item, rules).length)}</p>
      <table className="admin-table plan-table">
        <thead><tr><th>Region or clinic</th><th>Owner</th><th>Due date</th></tr></thead>
        <tbody>
          {regions.map((r) => {
            const here = clinicsIn(r).filter((l) => rules.appliesAt(item, l));
            if (!here.length) return null;
            return (
              <Fragment key={r}>
                {row({ kind: 'region', place: r }, { n: here.length, own: here.filter((l) => plans.own(item.id, 'clinic', l)).length })}
                {open.includes(r) && here.map((l) => <Fragment key={l}>{row({ kind: 'clinic', place: l })}</Fragment>)}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      <div className="row gap"><span className="muted small grow">Changes save as you make them.</span><button className="btn primary" onClick={onClose}>Done</button></div>
    </Modal>
  );
}

/** A date field that saves once the date is whole, not on every keystroke in the year. */
function DateBox({ label, value, disabled, onSave }: { label: string; value: string; disabled: boolean; onSave: (due: string | null) => void }) {
  const [draft, setDraft] = useState(value);
  return <input type="date" aria-label={label} disabled={disabled} value={draft} onChange={(e) => {
    const v = e.target.value;
    setDraft(v);
    if ((!v || v >= '2000-01-01') && v !== value) onSave(v || null);
  }} />;
}

/** Sets one owner, one due date or both on every clinic task of a phase, or of the project, at one region or clinic. */
export function PlanManyDialog({ b, start, onClose }: { b: BoardApi; start: PlanPlace | null; onClose: () => void }) {
  const { users } = useApp();
  const { data, regions, clinics, clinicsIn, rules, plans } = usePlaces(b);
  // Only phases with tasks on the Rollout count. One is filled in; with more, the person picks.
  const inRollout = data.items.filter((i) => rules.isClinicTask(i) && !FOLLOW_UP.test(i.name));
  const phases = data.groups.filter((g) => inRollout.some((i) => i.group_id === g.id));
  const [picked, setPhase] = useState('');
  const phase = phases.length === 1 ? String(phases[0].id) : picked;
  const [place, setPlace] = useState(start ? `${start.kind}|${start.place}` : '');
  const [owner, setOwner] = useState('');
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);
  const kind = place.startsWith('clinic|') ? 'clinic' : 'region';
  const name = place.slice(place.indexOf('|') + 1);
  const at = place ? (kind === 'clinic' ? [name] : clinicsIn(name)) : [];
  const targets = inRollout.filter((i) => (phase === 'all' || i.group_id === Number(phase)) && at.some((l) => rules.appliesAt(i, l)));
  const replaced = targets.filter((i) => { const set = plans.own(i.id, kind, name); return (owner && set?.owner_id && set.owner_id !== Number(owner)) || (due && set?.due && set.due !== due); }).length;
  const subs = targets.filter((i) => i.parent_id).length;
  const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
  const covers = [count(targets.length - subs, 'task'), subs > 0 && count(subs, 'subtask')].filter(Boolean).join(' and ');
  const apply = async () => {
    setBusy(true);
    const ok = await b.setPlan(targets.map((i) => i.id), [{ kind, place: name }], { ...(owner && { owner_id: Number(owner) }), ...(due && { due }) });
    setBusy(false);
    if (ok) { toast(`Set for ${name}: ${covers}`); onClose(); }
  };
  return (
    <Modal title="Set owners and dates" onClose={onClose}>
      <div className="plan-many">
        {phases.length === 1 ? <p className="plan-phase">Phase<strong>{phases[0].title}</strong></p>
          : <label>Phase<select value={phase} onChange={(e) => setPhase(e.target.value)}><option value="">Pick a phase</option><option value="all">All {phases.length} phases</option>{phases.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</select></label>}
        <label>Region or clinic<select value={place} onChange={(e) => setPlace(e.target.value)}><option value="">Pick one</option>
          <optgroup label="Regions">{regions.map((r) => <option key={r} value={`region|${r}`}>{r} region</option>)}</optgroup>
          <optgroup label="Clinics">{clinics.map((l) => <option key={l} value={`clinic|${l}`}>{l}</option>)}</optgroup></select></label>
        <label>Owner<select value={owner} onChange={(e) => setOwner(e.target.value)}><option value="">Leave as it is</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
        <label>Due date<input type="date" value={due} min="2000-01-01" onChange={(e) => setDue(e.target.value)} /></label>
        <p className="muted small">{!phase || !place ? `Pick ${[!phase && 'a phase', !place && 'a region or clinic'].filter(Boolean).join(' and ')} to see how many tasks this changes.`
          : `This covers ${covers}.${!owner && !due ? ' Pick an owner, a due date or both.' : ''}${replaced ? ` ${replaced} already ${replaced === 1 ? 'has' : 'have'} a different owner or date here, which will be replaced.` : ''}${kind === 'region' ? ' Clinics with their own owner or date keep it.' : ''}`}</p>
        <div className="row gap"><span className="grow" /><button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy || !targets.length || (!owner && !due) || (!!due && due < '2000-01-01')} onClick={apply}>{busy ? 'Saving…' : 'Apply'}</button></div>
      </div>
    </Modal>
  );
}
