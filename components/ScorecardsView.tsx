'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Fragment, useCallback, useEffect, useState } from 'react';
import type { Board, Review, ReviewDecision } from '@/lib/types';
import type { LocationScore, Scorecard } from '@/lib/scorecards';
import { api, attempt, toast } from './api';
import { FilterBar, filterSummary, locationMatches, projectMatches, useFilters, useRegionOf } from './Filters';
import { Icon } from './Icon';
import { Modal } from './Popover';
import { useApp } from './Shell';
import { relTime, shortDate, todayStr } from './util';
import { todayISO } from '@/lib/health';

type Project = { id: number; name: string; questions: number; locations: number; owner_id: number | null; sponsor_id: number | null; goal: string; department: string; places: string[] };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthName = (m: string) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
const lastMonths = () => Array.from({ length: 6 }, (_, i) => { const [y, m] = todayISO().split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 - i, 1)); return d.toISOString().slice(0, 7); });
const bandFor = (goal: number, coach: number) => (s: number | null) => (s === null ? '' : s >= goal ? 'band-goal' : s >= coach ? 'band-coach' : 'band-low');
const DECISIONS: { id: ReviewDecision; label: string }[] = [
  { id: 'continue', label: 'Continue as planned' }, { id: 'adjust', label: 'Adjust the plan' }, { id: 'pause', label: 'Pause or stop' },
];

/** The routines that replace the status meeting: a monthly location score and a quarterly project review. */
export function ScorecardsView() {
  const { user, userById } = useApp();
  const asked = Number(useSearchParams().get('project')) || null;
  const [data, setData] = useState<{ projects: Project[]; reviews: Review[] } | null>(null);
  const [projectId, setProjectId] = useState<number | null>(asked);
  const [month, setMonth] = useState(lastMonths()[0]);
  const [card, setCard] = useState<Scorecard | null>(null);
  const [entering, setEntering] = useState<LocationScore | null>(null);
  const [editQs, setEditQs] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  const [places, setPlaces, clearPlaces] = useFilters();
  const regionOf = useRegionOf();

  const loadList = useCallback(() => api<{ projects: Project[]; reviews: Review[] }>('/scorecards').then((d) => {
    setData(d);
    setProjectId((cur) => cur ?? d.projects.find((p) => p.locations > 0 && p.questions > 0)?.id ?? d.projects.find((p) => p.locations > 0)?.id ?? d.projects[0]?.id ?? null);
  }).catch((e) => toast(e.message)), []);
  const loadCard = useCallback(async () => { if (projectId) await api<Scorecard>(`/scorecards/${projectId}?month=${month}`).then(setCard).catch((e) => toast(e.message)); }, [projectId, month]);
  useEffect(() => { loadList(); }, [loadList]);
  // When the filters rule out the project on show, move to one that fits.
  useEffect(() => {
    if (!data) return;
    const fits = data.projects.filter((p) => projectMatches({ ...p, locations: p.places }, places, regionOf));
    if (fits.length && !fits.some((p) => p.id === projectId)) setProjectId((fits.find((p) => p.locations > 0 && p.questions > 0) ?? fits[0]).id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [places, data]);
  useEffect(() => { setCard(null); loadCard(); }, [loadCard]);
  if (!data) return <div className="center-screen"><div className="spinner" /></div>;

  // Projects that fit the goal, team, region and clinic filters; the scored project stays listed so the table never goes blank.
  const fit = new Set(data.projects.filter((p) => projectMatches({ ...p, locations: p.places }, places, regionOf)).map((p) => p.id));
  const choices = data.projects.filter((p) => fit.has(p.id) || p.id === projectId);
  const project = data.projects.find((p) => p.id === projectId);
  const today = todayStr();
  const reviews = data.reviews.filter((r) => fit.has(r.board_id));
  const open = reviews.filter((r) => r.status === 'open');
  const decided = reviews.filter((r) => r.status === 'decided');
  const regions = (card?.regions ?? [])
    .map((r) => {
      const locations = r.locations.filter((l) => locationMatches(l.name, places, regionOf));
      if (locations.length === r.locations.length) return { ...r, locations };
      // Some clinics are filtered out, so the region row sums up only the ones on show.
      const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x !== null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
      const byQuestion = Object.fromEntries((card?.questions ?? []).map((qq) => {
        const ans = locations.map((l) => l.answers[qq]).filter((v) => v !== undefined);
        return [qq, ans.length ? Math.round((ans.filter(Boolean).length / ans.length) * 100) : null];
      }));
      return { ...r, locations, score: avg(locations.map((l) => l.score)), prev: avg(locations.map((l) => l.prev)), byQuestion };
    })
    .filter((r) => r.locations.length);
  const narrowed = filterSummary(places, ['goal', 'department', 'region', 'location']);
  const readOnly = user.role === 'viewer';
  const goal = card?.goal ?? 90, coach = card?.coach ?? 70;
  const band = bandFor(goal, coach);

  return (
    <div className="page-pad scorecards">
      <div className="row"><h1 className="grow">Scorecards and reviews</h1></div>
      <p className="muted">Two routines that replace the status meeting: a monthly score for each location, and a quarterly review of each project.</p>

      <FilterBar show={['goal', 'department', 'region', 'location']} filters={places} onChange={setPlaces} onClear={clearPlaces} />

      <section className="co-goal">
        <header>
          <h2>Monthly clinic score</h2>
          <span className="push row gap">
            <select aria-label="Project" value={projectId ?? ''} onChange={(e) => setProjectId(Number(e.target.value))}>
              {choices.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <select aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value)}>
              {lastMonths().map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
            </select>
            {user.role === 'admin' && project && project.locations > 0 && <button className="btn" onClick={() => setEditQs(true)}>Questions ({card?.questions.length ?? project.questions})</button>}
          </span>
        </header>
        <p className="muted small"><span className="band-goal pill tiny">{goal}%+ at goal</span> <span className="band-coach pill tiny">{coach} to {goal - 1}% coach</span> <span className="band-low pill tiny">Under {coach}% {project?.locations ? 'training task' : 'needs attention'}</span>
          {project && <> <Link href={`/boards/${project.id}?view=overview`}>Compliance goal {goal}%</Link>, set on the project&apos;s Overview</>}</p>
        {card && card.outcomes.length > 0 && (
          <div className="outcomes" aria-label="Outcome">
            {card.outcomes.map((m) => (
              <div key={m.id} className="outcome">
                <span className="muted small">Outcome</span><strong>{m.name}</strong>
                <span>Today <strong>{m.current || '—'}</strong></span><span className="muted">Goal {m.target || '—'}{m.baseline ? ` · started at ${m.baseline}` : ''}</span>
              </div>
            ))}
          </div>
        )}
        {!project ? <p className="muted">No projects yet.</p>
          : !card ? <div className="spinner" />
          : project.locations === 0 ? <OnTimeScore card={card} band={band} />
          : card.questions.length === 0 ? <p className="muted">Add the yes or no questions the regional manager answers on each monthly visit. Use the Questions button above.</p>
          : regions.length === 0 ? <p className="muted">None of this project&apos;s locations match {narrowed}.</p>
          : (
            <table className="admin-table co-table score-table">
              <thead><tr><th>Region / clinic</th>{card.questions.map((qq) => <th key={qq} className="center q-head" title={qq}>{qq}</th>)}<th className="center">Overall</th><th>Change from last month</th><th>What happened next</th><th /></tr></thead>
              <tbody>
                {regions.map((r) => (
                  <Fragment key={r.name}>
                    <tr className="score-region">
                      <td><strong>{r.name}</strong><span className="muted small">{r.locations.length} {r.locations.length === 1 ? 'clinic' : 'clinics'}</span></td>
                      {card.questions.map((qq) => <td key={qq} className="center">{r.byQuestion[qq] === null ? '—' : `${r.byQuestion[qq]}%`}</td>)}
                      <td className="center"><span className={`pill tiny ${band(r.score)}`}>{r.score === null ? '—' : `${r.score}%`}</span></td>
                      <td>{change(r.score, r.prev)}</td>
                      <td className="small">{nextStep(r.score, r.locations, goal, coach)}</td>
                      <td />
                    </tr>
                    {r.locations.map((l) => (
                      <tr key={l.name} className="score-loc">
                        <td className="indent">{l.name}</td>
                        {card.questions.map((qq) => <td key={qq} className="center">{l.answers[qq] === undefined ? <span className="muted">–</span> : l.answers[qq] ? <span className="yes">Yes</span> : <span className="no">No</span>}</td>)}
                        <td className="center"><span className={`pill tiny ${band(l.score)}`}>{l.score === null ? '—' : `${l.score}%`}</span></td>
                        <td className="small">{change(l.score, l.prev)}</td>
                        <td className="small">{l.training ? <span className="overdue">Training task created</span> : ''}</td>
                        <td className="right">{!readOnly && <button className="btn ghost" onClick={() => setEntering(l)} aria-label={`${l.score === null ? 'Enter score' : 'Edit score'} for ${l.name}`}>{l.score === null ? 'Enter score' : 'Edit score'}</button>}</td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          )}
        <p className="muted small">{project && project.locations === 0
          ? 'How a score is made for a project without clinics: the share of its tasks due that month that were done by their due date. Nobody types it in.'
          : `How a score is made: on the monthly visit someone answers yes or no for each question at each clinic. The score is the share of yes answers. A complete score under ${coach}% creates a training task on the project for its owner.`}</p>
      </section>

      <section className="co-goal">
        <header><h2>Quarterly project reviews</h2><span className="muted small">Every 90 days from a project&apos;s start, its owner reviews it and records a decision.</span></header>
        {open.length === 0 && narrowed ? <p className="muted">No open reviews for {narrowed}.</p> : open.length === 0 ? <p className="muted">No reviews yet. Set a start date on a project&apos;s Overview tab and its first review is scheduled 90 days later.</p> : (
          <table className="admin-table co-table">
            <thead><tr><th>Project</th><th>Due</th><th>Owner</th><th>Status</th><th /></tr></thead>
            <tbody>
              {open.map((r) => {
                const p = data.projects.find((x) => x.id === r.board_id);
                const soon = r.due <= today ? 'overdue' : '';
                return (
                  <tr key={r.id}>
                    <td><Link className="co-name" href={`/boards/${r.board_id}?view=overview`}>{r.board_name}</Link></td>
                    <td className={soon}>{shortDate(r.due)}</td>
                    <td className="small">{(p?.owner_id && userById.get(p.owner_id)?.name) || <span className="muted">Not set</span>}</td>
                    <td>{r.notes ? 'Notes started' : 'Not started'}</td>
                    <td className="right"><button className="btn" onClick={() => setReview(r)}>Open review</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {decided.length > 0 && (
          <ul className="co-attention">
            {decided.map((r) => (
              <li key={r.id}>
                <span className="co-kind" style={{ color: r.decision === 'pause' ? '#c8333f' : r.decision === 'adjust' ? '#9a6a00' : '#1f9d6b' }}>{DECISIONS.find((d) => d.id === r.decision)?.label}</span>
                <span>{r.board_name} · review due {shortDate(r.due)}</span>
                <span className="muted small">Decided by {r.decided_by ? userById.get(r.decided_by)?.name : 'someone'} {r.decided_at ? relTime(r.decided_at) : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {entering && card && projectId && (
        <ScoreDialog loc={entering} card={card} canAdd={user.role === 'admin'} onAddQuestion={async (qq) => {
          // Use the list the server kept: it trims long questions and keeps at most 20.
          const saved = await attempt(api<Board>(`/boards/${projectId}`, 'PATCH', { overview: { score_items: [...card.questions, qq] } }));
          if (!saved) return false;
          setCard({ ...card, questions: saved.overview.score_items }); loadList();
          if (!saved.overview.score_items.includes(qq)) toast('That question was not added: a project can have up to 20 questions of 160 characters each');
          return true;
        }} onClose={() => setEntering(null)} onSave={async (answers) => {
          const r = await attempt(api<{ score: number | null }>(`/scorecards/${projectId}`, 'POST', { month, location: entering.name, answers }));
          // Reload before closing, so reopening the dialog right away shows the answers just saved.
          if (r) { await loadCard(); setEntering(null); toast(`${entering.name}: ${r.score ?? '—'}%`); }
        }} />
      )}
      {editQs && projectId && card && (
        <QuestionsDialog questions={card.questions} onClose={() => setEditQs(false)} onSave={async (score_items) => {
          if (await attempt(api(`/boards/${projectId}`, 'PATCH', { overview: { score_items } }))) { setEditQs(false); loadCard(); loadList(); }
        }} />
      )}
      {review && <ReviewDialog review={review} onClose={() => setReview(null)} onSaved={() => { setReview(null); loadList(); }} />}
    </div>
  );
}

function change(now: number | null, prev: number | null) {
  if (now === null || prev === null) return <span className="muted">—</span>;
  const d = now - prev;
  if (d === 0) return 'No change';
  return <span className={d < 0 ? 'overdue' : 'up'}>{d > 0 ? `Up ${d}` : `Down ${-d}`}</span>;
}

function nextStep(score: number | null, locs: LocationScore[], goal: number, coachAt: number) {
  if (score === null) return <span className="muted">Not scored yet</span>;
  const low = locs.filter((l) => l.score !== null && l.score < coachAt);
  const coach = locs.filter((l) => l.score !== null && l.score >= coachAt && l.score < goal);
  if (low.length) return <span className="overdue">Training for {low.length} {low.length === 1 ? 'clinic' : 'clinics'}</span>;
  if (coach.length) return `Regional manager coaching ${coach.length} ${coach.length === 1 ? 'clinic' : 'clinics'}`;
  return 'Nothing needed';
}

/** The score of a project without clinics: tasks due this month that were done on time. */
function OnTimeScore({ card, band }: { card: Scorecard; band: (s: number | null) => string }) {
  const t = card.onTime;
  if (!t.counted) return <p className="muted">No tasks were due in this month yet, so there is no score. The score is worked out from tasks done by their due date.</p>;
  return (
    <div className="on-time">
      <div className="row gap">
        <span className={`pill ${band(t.score)} on-time-score`} aria-label="On-time score">{t.score}%</span>
        <span><strong>{t.counted - t.late.length} of {t.counted}</strong> tasks due this month were done on time</span>
        <span className="small">{change(t.score, t.prev)}</span>
      </div>
      {t.late.length > 0 && (
        <ul className="drill-list">
          {t.late.map((l) => (
            <li key={l.id}>
              <Link href={`/boards/${card.board_id}?item=${l.id}`}>{l.name}</Link>
              <span className="small">due {shortDate(l.due)}</span>
              <span className={l.done ? 'small' : 'small overdue'}>{l.done ? 'Done late' : 'Not done'}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ScoreDialog({ loc, card, canAdd, onAddQuestion, onClose, onSave }: {
  loc: LocationScore; card: Scorecard; canAdd: boolean; onAddQuestion: (q: string) => Promise<boolean>; onClose: () => void; onSave: (a: Record<string, boolean | null>) => void;
}) {
  const [a, setA] = useState<Record<string, boolean | undefined>>(loc.answers);
  const [newQ, setNewQ] = useState('');
  const addQ = async () => {
    const qq = newQ.trim();
    if (!qq) return;
    if (card.questions.includes(qq)) { toast('That question is already on the list'); return; }
    if (await onAddQuestion(qq)) setNewQ('');
  };
  const answered = card.questions.filter((qq) => a[qq] !== undefined);
  const yes = answered.filter((qq) => a[qq]).length;
  return (
    <Modal title={`${loc.name} · ${monthName(card.month)}`} onClose={onClose}>
      <form className="form-stack" onSubmit={(e) => { e.preventDefault(); onSave(Object.fromEntries(card.questions.map((qq) => [qq, a[qq] ?? null]))); }}>
        <p className="muted">{card.board_name}. Answer yes or no for each question from this month's visit. Click a chosen answer again to clear it.</p>
        <ol className="yn-list">
          {card.questions.map((qq) => (
            <li key={qq}>
              <span className="grow">{qq}</span>
              <span className="seg" role="group" aria-label={qq}>
                <button type="button" aria-pressed={a[qq] === true} className={a[qq] === true ? 'on yes' : ''} onClick={() => setA({ ...a, [qq]: a[qq] === true ? undefined : true })}>Yes</button>
                <button type="button" aria-pressed={a[qq] === false} className={a[qq] === false ? 'on no' : ''} onClick={() => setA({ ...a, [qq]: a[qq] === false ? undefined : false })}>No</button>
              </span>
            </li>
          ))}
        </ol>
        {canAdd && (
          <div className="row gap add-question">
            <input value={newQ} maxLength={160} onChange={(e) => setNewQ(e.target.value)} placeholder="Add a question for every clinic in this project" aria-label="New question"
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addQ(); } }} />
            <button type="button" className="btn" onClick={addQ} disabled={!newQ.trim()}><Icon name="plus" />Add question</button>
          </div>
        )}
        <div className="row gap"><span className="muted small grow">{answered.length ? `${Math.round((yes / answered.length) * 100)}% from ${answered.length} of ${card.questions.length} answers` : 'No answers yet'}</span>
          {answered.length > 0 && <button type="button" className="btn ghost danger" onClick={() => setA({})}>Clear all answers</button>}
          <button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary">Save score</button></div>
      </form>
    </Modal>
  );
}

function QuestionsDialog({ questions, onClose, onSave }: { questions: string[]; onClose: () => void; onSave: (q: string[]) => void }) {
  const [list, setList] = useState(questions);
  const [newQ, setNewQ] = useState('');
  const add = () => { const qq = newQ.trim(); if (qq && !list.includes(qq)) setList([...list, qq]); setNewQ(''); };
  const move = (i: number, d: -1 | 1) => { const j = i + d; if (j < 0 || j >= list.length) return; const next = [...list]; [next[i], next[j]] = [next[j], next[i]]; setList(next); };
  return (
    <Modal title="Scorecard questions" onClose={onClose}>
      <div className="form-stack">
        <p className="muted small">The regional manager answers each question yes or no for every clinic, once a month. The clinic's score is the share of yes answers.</p>
        {list.length === 0 ? <p className="muted">No questions yet. Add the first one below.</p> : (
          <ol className="q-list">
            {list.map((qq, i) => (
              <li key={qq}>
                <span className="grow">{qq}</span>
                <button type="button" className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move up: ${qq}`}><Icon name="down" size={14} className="flip" /></button>
                <button type="button" className="icon-btn" onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label={`Move down: ${qq}`}><Icon name="down" size={14} /></button>
                <button type="button" className="icon-btn" onClick={() => setList(list.filter((x) => x !== qq))} aria-label={`Remove: ${qq}`}><Icon name="trash" size={14} /></button>
              </li>
            ))}
          </ol>
        )}
        <div className="row gap add-question">
          <input autoFocus value={newQ} maxLength={160} disabled={list.length >= 20} onChange={(e) => setNewQ(e.target.value)} placeholder="Example: Water offered in the waiting room" aria-label="New question"
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
          <button type="button" className="btn" onClick={add} disabled={!newQ.trim()}><Icon name="plus" />Add</button>
        </div>
        <p className="muted small">Removing a question keeps past answers but leaves it out of new scores.</p>
        <div className="row gap"><span className="grow" /><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn primary" onClick={() => onSave(list)}>Save questions</button></div>
      </div>
    </Modal>
  );
}

function ReviewDialog({ review, onClose, onSaved }: { review: Review; onClose: () => void; onSaved: () => void }) {
  const { userById } = useApp();
  const [board, setBoard] = useState<Board | null>(null);
  const [notes, setNotes] = useState(review.notes);
  useEffect(() => { api<{ board: Board }>(`/boards/${review.board_id}`).then((d) => setBoard(d.board)).catch(() => {}); }, [review.board_id]);
  const save = async (decision?: ReviewDecision) => {
    if (await attempt(api(`/reviews/${review.id}`, 'PATCH', { notes, ...(decision ? { decision } : {}) }))) { toast(decision ? 'Decision saved. The next review is in 90 days.' : 'Notes saved'); onSaved(); }
  };
  const ov = board?.overview;
  return (
    <Modal title={`Quarterly review: ${review.board_name}`} onClose={onClose} wide>
      <div className="form-stack review-form">
        <p className="muted">Due {shortDate(review.due)}{ov?.owner_id ? ` · Owner ${userById.get(ov.owner_id)?.name}` : ''}</p>
        <h3>1 · Is it meeting its goals?</h3>
        {!ov ? <div className="spinner" /> : ov.measures.length === 0 ? <p className="ov-warn">This project has no success measures. Add them on its Overview tab.</p> : (
          <table className="admin-table"><thead><tr><th>Success measure</th><th>Goal</th><th>Started at</th><th>Now</th><th>Last update</th></tr></thead>
            <tbody>{ov.measures.map((m) => <tr key={m.id}><td><strong>{m.name}</strong></td><td>{m.target || '—'}</td><td>{m.baseline || '—'}</td><td><strong>{m.current || '—'}</strong></td><td className="muted">{m.updated_at ? relTime(m.updated_at) : 'Never'}</td></tr>)}</tbody>
          </table>
        )}
        <h3>2 · What is working, what is not</h3>
        <label className="pw-label">The owner writes three or four sentences
          <textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        <h3>3 · Decision</h3>
        <div className="row gap decision-row">
          {DECISIONS.map((d) => <button key={d.id} className={`btn ${d.id === 'continue' ? 'primary' : d.id === 'pause' ? 'danger' : ''}`} onClick={() => save(d.id)}>{d.label}</button>)}
          <span className="grow" />
          <button className="btn ghost" onClick={() => save()}>Save notes only</button>
        </div>
        <p className="muted small">The decision is saved with the date and who made it. The next review is created 90 days out.</p>
      </div>
    </Modal>
  );
}
