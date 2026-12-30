'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { NO_GOAL, totalsOf, type CompanyData } from '@/lib/company';
import { SHOW_GOALS } from '@/lib/features';
import type { Scorecard } from '@/lib/scorecards';
import type { WorkloadData } from '@/lib/workload';
import type { CompanyRules, Handoff, Review } from '@/lib/types';
import { loadLevel } from '@/lib/workload';
import { api } from './api';
import { FilterBar, filterSummary, locationMatches, projectMatches, useFilters, useRegionOf } from './Filters';
import { Icon } from './Icon';
import { useApp } from './Shell';
import { shortDate, todayStr, addDays } from './util';

type All = {
  company: CompanyData; work: WorkloadData; handoffs: { open: Handoff[]; rules: CompanyRules };
  reviews: Review[]; cards: Scorecard[];
};

/** One page for leadership, live any time and printable. */
export function ReportView() {
  const { orgName, departments } = useApp();
  const [d, setD] = useState<All | null>(null);
  const [error, setError] = useState('');
  const [places, setPlaces, clearPlaces] = useFilters();
  const regionOf = useRegionOf();
  useEffect(() => {
    (async () => {
      const [company, work, handoffs, sc] = await Promise.all([
        api<CompanyData>('/company'), api<WorkloadData>('/workload'),
        // Handoffs may be admin-only; the report still works without them.
        api<{ open: Handoff[]; rules: CompanyRules }>('/handoffs').catch(() => ({ open: [] as Handoff[], rules: { stuckDays: 3 } as CompanyRules })),
        api<{ projects: { id: number; questions: number; locations: number }[]; reviews: Review[] }>('/scorecards'),
      ]);
      const cards = await Promise.all(sc.projects.filter((p) => p.questions && p.locations).map((p) => api<Scorecard>(`/scorecards/${p.id}`)));
      setD({ company, work, handoffs, reviews: sc.reviews, cards });
    })().catch((e) => setError(e.message));
  }, []);
  if (error) return <div className="page-pad"><p className="form-error">{error}</p></div>;
  if (!d) return <div className="center-screen"><div className="spinner" /></div>;

  // Goal, team, region and clinic narrow the whole report to the projects that fit.
  const narrowed = filterSummary(places, ['goal', 'department', 'region', 'location']);
  const goals = d.company.goals
    .map((g) => ({ ...g, projects: g.projects.filter((p) => projectMatches({ ...p, goal: p.goal === NO_GOAL ? '' : p.goal }, places, regionOf)) }))
    .filter((g) => g.projects.length);
  const projects = goals.flatMap((g) => g.projects);
  // By goal while goals are shown, otherwise by department in the order of the company's list, with "No department" last.
  const groups = SHOW_GOALS ? goals : [...new Set([...departments, ...projects.map((p) => p.department).sort()])].filter(Boolean).concat('')
    .map((name) => ({ name: name || 'No department', projects: projects.filter((p) => p.department === name) }))
    .filter((g) => g.projects.some((p) => p.health.status !== 'done'));
  const ids = new Set(projects.map((p) => p.id));
  const today = todayStr();
  const t = narrowed ? totalsOf(projects, goals.filter((g) => g.name !== NO_GOAL).length) : d.company.totals;
  const attention = narrowed ? d.company.attention.filter((a) => ids.has(a.board_id)) : d.company.attention;
  const handoffs = narrowed ? d.handoffs.open.filter((h) => ids.has(h.board_id)) : d.handoffs.open;
  const reviews = narrowed ? d.reviews.filter((r) => ids.has(r.board_id)) : d.reviews;
  const people = places.department ? d.work.people.filter((p) => p.department === places.department) : d.work.people;
  const cards = d.cards.filter((c) => ids.has(c.board_id)).map((c) => ({
    ...c, regions: c.regions.filter((r) => !places.region || r.name === places.region)
      .map((r) => places.location ? { ...r, name: places.location, score: r.locations.find((l) => locationMatches(l.name, places, regionOf))?.score ?? null } : r)
      .filter((r) => !places.location || r.locations.some((l) => l.name === places.location)),
  })).filter((c) => c.regions.length);
  const workProjects = d.work.projects.filter((p) => ids.has(p.id) || !narrowed);
  const est = workProjects.reduce((s, p) => s + p.doneEstimate, 0);
  const act = workProjects.reduce((s, p) => s + p.doneActual, 0);
  const hoursPct = est && act ? Math.round(((act - est) / est) * 100) : null;
  const stuckDays = d.handoffs.rules.stuckDays;
  const stuck = handoffs.filter((h) => Date.now() - Date.parse(h.created_at) > stuckDays * 86400000).length;
  // Filtered by goal, region or clinic, only next week's hours on the matching projects count.
  const nextWeek = (p: (typeof people)[number]) => (narrowed ? (p.tasks[1] ?? []).filter((x) => ids.has(x.board_id)).reduce((s, x) => s + x.hours, 0) : p.planned[1] ?? 0);
  const overNext = people.filter((p) => p.hours_per_week > 0 && loadLevel(nextWeek(p), p.hours_per_week) === 'over');
  const reviewsDue = reviews.filter((r) => r.status === 'open' && r.due <= addDays(today, 14));
  const month = new Date().toLocaleString(undefined, { month: 'long', year: 'numeric' });

  return (
    <div className="page-pad report">
      <div className="row no-print"><Link href="/scorecards" className="link-btn">← Scorecards and reviews</Link><span className="grow" />
        <button className="btn" onClick={() => window.print()}><Icon name="table" />Print or save as PDF</button></div>
      <FilterBar show={['goal', 'department', 'region', 'location']} filters={places} onChange={setPlaces} onClear={clearPlaces} />
      <header className="report-head">
        <h1>CEO / COO report · {month}</h1>
        {narrowed && <p className="report-scope">Showing only: <strong>{narrowed}</strong></p>}
        <p className="muted">{orgName || 'PlanAscend'} · Live as of {shortDate(today)}. Everything below comes from the projects themselves.</p>
      </header>

      <section className="report-block">
        <h2>1 · Are the projects doing what we wanted?</h2>
        <dl className="report-dl">
          <dt>Projects</dt><dd>{t.active} active: <b className="ok">{t.on_track} on track</b>, <b className="warn">{t.at_risk} at risk</b>, <b className="bad">{t.behind} behind</b></dd>
          <dt>{SHOW_GOALS ? 'By goal' : 'By department'}</dt><dd>{groups.length === 0 ? (projects.length ? 'No active projects.' : 'No projects match these filters.') : groups.map((g) => {
            const active = g.projects.filter((p) => p.health.status !== 'done');
            return <span key={g.name} className="block">{g.name}: {active.filter((p) => p.health.status === 'on_track').length} of {active.length} on track</span>;
          })}</dd>
          <dt>Success measures</dt><dd>{projects.filter((p) => p.measure).length} of {projects.length} projects have one. {attention.filter((a) => a.kind === 'stale').length} not updated on time.</dd>
        </dl>
      </section>

      <section className="report-block">
        <h2>2 · What is working, what is not</h2>
        <dl className="report-dl">
          <dt>Execution</dt><dd>{t.overdue} tasks overdue · {handoffs.length} handoffs open, {stuck} stuck · {t.stuck} tasks stuck</dd>
          <dt>Hours</dt><dd>{hoursPct === null ? 'Too early to say: no finished tasks with both estimate and actual hours.' : Math.abs(hoursPct) <= 10 ? 'Finished work is on estimate.' : `Finished work is ${Math.abs(hoursPct)}% ${hoursPct > 0 ? 'over' : 'under'} estimate.`}</dd>
          <dt>Compliance</dt><dd>{cards.length === 0 ? (narrowed ? 'No monthly scorecards for these filters.' : 'No monthly scorecards yet.') : cards.map((c) => {
            const scored = c.regions.filter((r) => r.score !== null);
            const low = scored.filter((r) => (r.score ?? 0) < 70);
            return <span key={c.board_id} className="block">{c.board_name}: {scored.filter((r) => (r.score ?? 0) >= 80).length} of {scored.length} {places.location ? 'clinic' : scored.length === 1 ? 'region' : 'regions'} above 80%{low.length ? `. ${low.map((r) => `${r.name} at ${r.score}%`).join(', ')}, training under way.` : '.'}</span>;
          })}</dd>
          <dt>People</dt><dd>{overNext.length === 0 ? (narrowed ? 'Nobody is over their project hours next week on these projects.' : 'Nobody is over their project hours next week.') : `${overNext.length} ${overNext.length === 1 ? 'person is' : 'people are'} over their project hours next week: ${overNext.map((p) => p.name).join(', ')}.`}</dd>
        </dl>
      </section>

      <section className="report-block">
        <h2>3 · Needs you</h2>
        <dl className="report-dl">
          <dt>Reviews</dt><dd>{reviewsDue.length === 0 ? 'No quarterly reviews due in the next two weeks.' : reviewsDue.map((r) => <span key={r.id} className="block">{r.board_name}: quarterly review due {shortDate(r.due)}</span>)}</dd>
          <dt>Attention</dt><dd>{attention.length === 0 ? 'Nothing.' : attention.slice(0, 6).map((a, i) => <span key={i} className="block">{a.title}: {a.detail}</span>)}</dd>
        </dl>
      </section>
      <p className="muted small no-print"><Link href="/company">Open the live Company view</Link></p>
    </div>
  );
}
