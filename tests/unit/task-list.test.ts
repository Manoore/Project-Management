import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countTasks, endOfWeek, fitsFilter, NO_TASK_FILTER, startOfWeek, weekPlan, whenOf, type ListedTask, type TaskFilter } from '../../lib/task-list.ts';

const today = '2026-12-30'; // a Wednesday
let next = 1;
const task = (p: Partial<ListedTask>): ListedTask => {
  const id = next++;
  return { key: String(id), id, kind: 'task', name: 't', parent: null, board_id: 1, board_name: 'b', phase: '', status: 'Not started', status_color: '', priority: '', priority_color: '',
    done: false, stuck: false, overdue: false, when: 'future', due: null, done_on: null, stuck_note: '', people: [1], clinics: [], ...p };
};
const fits = (t: ListedTask, f: Partial<TaskFilter>) => fitsFilter(t, { ...NO_TASK_FILTER, ...f }, today);

test('weeks end on Sunday', () => {
  assert.equal(endOfWeek(today), '2027-01-03');
  assert.equal(endOfWeek('2027-01-03'), '2027-01-03');
  assert.equal(endOfWeek('2027-01-04'), '2027-01-10');
});

test('the week calendar', () => {
  assert.equal(startOfWeek(today), '2026-12-28');
  assert.equal(startOfWeek('2027-01-03'), '2026-12-28');
  assert.equal(startOfWeek(today, -1), '2026-12-21');
  const tasks = [
    task({ name: 'late', due: '2026-12-22', overdue: true }), task({ name: 'late this week', due: '2026-12-28', overdue: true }),
    task({ name: 'sunday', due: '2027-01-03' }), task({ name: 'finished', due: '2026-12-22', done: true, done_on: '2026-12-29' }),
    task({ name: 'finished, no date', done: true, done_on: '2026-12-29' }), task({ name: 'undated' }),
    task({ name: 'not mine', kind: 'delegated', due: '2026-12-30' }),
    task({ id: 900, name: 'clinic', kind: 'clinic', due: '2026-12-31', clinics: ['A'] }), task({ id: 900, name: 'clinic', kind: 'clinic', due: '2026-12-31', clinics: ['B'] }),
  ];
  const names = (p: ReturnType<typeof weekPlan>) => p.days.map((d) => d.cards.map((c) => c.task.name).join('+'));
  const now = weekPlan(tasks, '2026-12-28', today);
  assert.deepEqual(names(now), ['late this week', 'finished, no date', '', 'clinic', '', '', 'sunday']);
  assert.deepEqual(now.days[3].cards[0].places, ['A', 'B']);
  assert.deepEqual(now.overdue.map((c) => c.task.name), ['late']);
  assert.equal(now.undated, 1);
  const last = weekPlan(tasks, '2026-12-21', today);
  assert.deepEqual(names(last), ['', 'late+finished', '', '', '', '', '']);
  assert.equal(last.overdue.length, 0);
});

test('current, future and past cover every task once', () => {
  const end = endOfWeek(today);
  assert.equal(whenOf({ done: true, started: true, due: '2027-05-01' }, end), 'past');
  assert.equal(whenOf({ done: false, started: false, due: '2026-12-01' }, end), 'current');
  assert.equal(whenOf({ done: false, started: false, due: '2027-01-03' }, end), 'current');
  assert.equal(whenOf({ done: false, started: false, due: '2027-01-04' }, end), 'future');
  assert.equal(whenOf({ done: false, started: true, due: null }, end), 'current');
  assert.equal(whenOf({ done: false, started: false, due: null }, end), 'future');
});

test('date filters', () => {
  assert.ok(fits(task({ due: '2027-01-04' }), { date: 'next_week' }));
  assert.ok(!fits(task({ due: '2027-01-11' }), { date: 'next_week' }));
  assert.ok(!fits(task({ due: '2026-12-31', done: true }), { date: 'week' }));
  assert.ok(fits(task({ done: true, done_on: '2026-12-24' }), { date: 'done7' }));
  assert.ok(!fits(task({ done: true, done_on: '2026-12-23' }), { date: 'done7' }));
  assert.ok(fits(task({ due: '2026-11-10', done: true }), { date: 'between', from: '2026-11-01', to: '2026-11-30' }));
  assert.ok(!fits(task({}), { date: 'between', from: '2026-11-01' }));
});

test('a subtask is found by its parent\'s name, and counts leave clinic items apart', () => {
  assert.ok(fits(task({ kind: 'subtask', name: 'Book room', parent: 'Plan webinar' }), { text: 'webinar' }));
  const c = countTasks([
    task({ due: '2026-12-01', overdue: true, stuck: true }), task({ due: '2026-12-30' }), task({}),
    task({ done: true, done_on: today }), task({ kind: 'clinic', due: '2026-12-01', overdue: true }),
  ], today);
  assert.deepEqual(c, { open: 3, overdue: 1, week: 1, later: 1, stuck: 1, finished: 1, clinicOpen: 1, clinicLate: 1 });
});

test('other people\'s subtasks show only when asked for, and never count', () => {
  const t = task({ kind: 'delegated', name: 'Design slides', people: [2] });
  assert.ok(!fits(t, {}));
  assert.ok(fits(t, { kind: 'delegated' }));
  assert.equal(countTasks([t], today).open, 0);
});
