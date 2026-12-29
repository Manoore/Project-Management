import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergePlans, placePlans } from '../../lib/rollout-plan.ts';
import type { PlacePlan } from '../../lib/types.ts';

const regionOf = new Map([['Elm', 'West'], ['Oak', 'West'], ['Lake', 'North']]);
const items = [{ id: 1, parent_id: null }, { id: 2, parent_id: 1 }];
const west = { kind: 'region' as const, place: 'West' }, elm = { kind: 'clinic' as const, place: 'Elm' }, oak = { kind: 'clinic' as const, place: 'Oak' }, lake = { kind: 'clinic' as const, place: 'Lake' };
const at = (plans: PlacePlan[]) => placePlans(plans, items, regionOf).resolve;

test('a clinic follows its region, and its own setting wins field by field', () => {
  let plans = mergePlans([], [1], [west], { owner_id: 7, due: '2027-01-15' });
  plans = mergePlans(plans, [1], [elm], { due: '2027-02-01' });
  assert.deepEqual(at(plans)(1, elm, '2027-01-01'), { owner: 7, due: '2027-02-01' });
  assert.deepEqual(at(plans)(1, oak, '2027-01-01'), { owner: 7, due: '2027-01-15' });
  assert.deepEqual(at(plans)(1, lake, '2027-01-01'), { owner: null, due: '2027-01-01' });
  assert.deepEqual(at(plans)(1, elm, null, true), { owner: 7, due: '2027-01-15' });
});

test('a subtask follows its main task, but keeps its own due date', () => {
  const plans = mergePlans([], [1], [west], { owner_id: 7, due: '2027-01-15' });
  assert.deepEqual(at(plans)(2, elm, null), { owner: 7, due: '2027-01-15' });
  assert.deepEqual(at(plans)(2, elm, '2027-01-10'), { owner: 7, due: '2027-01-10' });
  assert.deepEqual(at(mergePlans(plans, [2], [west], { owner_id: 9 }))(2, elm, null), { owner: 9, due: '2027-01-15' });
});

test('clearing both fields drops the row', () => {
  const plans = mergePlans([], [1, 2], [west], { owner_id: 7, due: '2027-01-15' });
  assert.equal(mergePlans(plans, [1], [west], { due: null }).length, 2);
  assert.equal(mergePlans(plans, [1], [west], { due: null, owner_id: null }).length, 1);
});
