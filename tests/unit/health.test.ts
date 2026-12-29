// Fast checks of the numbers leaders read: run with `npm run test:unit`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countedHours, dayOf, dueDate, isBlockedLabel, projectHealth, setCompanyTimeZone, setDue } from '../../lib/health.ts';
import type { Column, Item } from '../../lib/types.ts';

const columns: Column[] = [
  { id: 'st', title: 'Status', type: 'status', labels: [
    { id: 's_todo', label: 'Not started', color: '#999999' }, { id: 's_doing', label: 'In progress', color: '#999999' },
    { id: 's_stuck', label: 'Stuck', color: '#999999', blocked: true }, { id: 's_done', label: 'Done', color: '#999999', done: true }] },
  { id: 'due', title: 'Due date', type: 'date' },
  { id: 'est', title: 'Est. hours', type: 'numbers', role: 'estimate' },
];
let next = 1;
const item = (values: Item['values'], parent_id: number | null = null): Item =>
  ({ id: next++, board_id: 1, group_id: 1, name: 't', position: 0, values, created_at: '', updated_at: '', parent_id });
const today = '2026-12-15';

test('a task with subtasks counts once, and is stuck or overdue when a subtask is', () => {
  const parent = item({ st: 's_doing', due: '2026-12-30', est: 10 });
  const items = [parent,
    item({ st: 's_stuck', est: 3 }, parent.id),
    item({ st: 's_doing', due: '2026-12-01', est: 4 }, parent.id),
    item({ st: 's_done', due: '2026-11-01' }, parent.id),
    item({ st: 's_done' })];
  const h = projectHealth({ columns, overview: undefined as never }, items, today);
  assert.equal(h.total, 2);
  assert.equal(h.done, 1);
  assert.equal(h.blocked, 1);
  assert.equal(h.overdue, 1);
  // The subtasks carry hours, so the parent's own 10 is not added on top.
  assert.equal(h.estimate, 7);
});

test('a task whose subtasks have no hours keeps its own', () => {
  const parent = item({ est: 5 });
  const hours = countedHours([parent, item({}, parent.id)], columns[2]);
  assert.equal(hours.get(parent.id), 5);
});

test('done subtasks and finished tasks never make a task overdue', () => {
  const parent = item({ st: 's_done', due: '2026-12-01' });
  const h = projectHealth({ columns, overview: undefined as never }, [parent, item({ st: 's_doing', due: '2026-12-01' }, parent.id)], today);
  assert.equal(h.overdue, 0);
});

test('today follows the company time zone', () => {
  const lateEvening = new Date('2026-12-15T03:00:00Z');
  setCompanyTimeZone('');
  assert.equal(dayOf(lateEvening), '2026-12-15');
  setCompanyTimeZone('America/Los_Angeles');
  assert.equal(dayOf(lateEvening), '2026-12-14');
  setCompanyTimeZone('Not/AZone');
  assert.equal(dayOf(lateEvening), '2026-12-15');
});

test('a label marked stuck counts as stuck, whatever its name', () => {
  assert.equal(isBlockedLabel({ id: 'a', label: 'On hold', color: '#999999', blocked: true }), true);
  assert.equal(isBlockedLabel({ id: 'b', label: 'Stuck', color: '#999999', blocked: false }), false);
  assert.equal(isBlockedLabel({ id: 'c', label: 'Blocked by vendor', color: '#999999' }), true);
});

test('the column marked as the due date wins over the first date column', () => {
  const cols: Column[] = [{ id: 'rev', title: 'Review', type: 'date' }, { id: 'due', title: 'Due', type: 'date', role: 'due' }];
  assert.equal(dueDate(cols, item({ rev: '2026-12-01', due: '2026-12-20' })), '2026-12-20');
  assert.equal(dueDate(cols, item({ rev: '2026-12-01' })), null);
  assert.equal(dueDate([cols[0]], item({ rev: '2026-12-01' })), '2026-12-01');
});

test('a new due date goes to the column the due date is read from', () => {
  const cols: Column[] = [{ id: 'a', title: 'Asked', type: 'date' }, { id: 'b', title: 'Target', type: 'date' }, { id: 't', title: 'Dates', type: 'timeline' }];
  const on = (values: Item['values'], columns = cols) => ({ item: { values } as Item, columns });
  const set = ({ item, columns }: ReturnType<typeof on>, due: string | null) => setDue(columns, item, due);
  assert.deepEqual(set(on({ b: '2027-01-05' }), '2027-01-09'), { b: '2027-01-09' });
  assert.deepEqual(set(on({ b: '2027-01-05' }), null), { b: null });
  assert.deepEqual(set(on({}), '2027-01-09'), { a: '2027-01-09' });
  assert.deepEqual(set(on({ t: { start: '2027-01-02', end: '2027-01-05' } }), '2027-01-09'), { t: { start: '2027-01-02', end: '2027-01-09' } });
  assert.deepEqual(set(on({ t: { start: '2027-01-02', end: '2027-01-05' } }), '2027-01-01'), { t: { start: '2027-01-01', end: '2027-01-01' } });
  assert.deepEqual(set(on({ b: '2027-01-05' }, [{ ...cols[0], role: 'due' }, cols[1]]), '2027-01-09'), { a: '2027-01-09' });
});
