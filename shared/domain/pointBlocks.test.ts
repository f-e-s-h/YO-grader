/** pointBlocks, criterionBlocks, pointBlockLayout and gradePointBlocks. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RevisionCriterionItem, RevisionGradingResult } from '@contract/types';
import samples from './__fixtures__/sample-revisions.json' with { type: 'json' };
import {
  POINT_BLOCK_LIMIT,
  blockValue,
  criterionBlocks,
  gradePointBlocks,
  pointBlockLayout,
  pointBlocks,
} from './pointBlocks';

const sample = samples[0] as unknown as RevisionGradingResult;

const criterion = (pointsAllocated: number, pointsEarned: number, name = 'c'): RevisionCriterionItem => ({
  criterion: name,
  pointsAllocated,
  pointsEarned,
  status: pointsEarned >= pointsAllocated ? 'passed' : pointsEarned > 0 ? 'partial' : 'missed',
  feedback: '',
});

const filled = (blocks: ReturnType<typeof pointBlocks>) => blocks.reduce((sum, b) => sum + blockValue(b), 0);

test('pointBlocks fills full blocks first, then a half block', () => {
  assert.deepEqual(pointBlocks(2, 4), ['full', 'full', 'empty', 'empty']);
  assert.deepEqual(pointBlocks(2.5, 4), ['full', 'full', 'half', 'empty']);
  assert.deepEqual(pointBlocks(0, 3), ['empty', 'empty', 'empty']);
  assert.deepEqual(pointBlocks(3, 3), ['full', 'full', 'full']);
});

test('pointBlocks rounds to the nearest half and clamps to 0..max', () => {
  assert.deepEqual(pointBlocks(1.3, 3), ['full', 'half', 'empty']);
  assert.deepEqual(pointBlocks(1.8, 3), ['full', 'full', 'empty']);
  assert.deepEqual(pointBlocks(9, 2), ['full', 'full']);
  assert.deepEqual(pointBlocks(-1, 2), ['empty', 'empty']);
  assert.deepEqual(pointBlocks(NaN, 2), ['empty', 'empty']);
  assert.deepEqual(pointBlocks(1, 2.5), []);
});

test('pointBlockLayout groups by criteria when their allocations add up to the maximum', () => {
  const layout = pointBlockLayout(12, 15, [
    criterion(3, 3, 'Vuon muutos'),
    criterion(4, 4, 'Induktiojännite'),
    criterion(4, 2, 'Lenz'),
    criterion(4, 3, 'Yksiköt'),
  ]);
  assert.ok(layout);
  assert.equal(layout.max, 15);
  assert.equal(layout.earned, 12);
  assert.deepEqual(
    layout.groups.map((g) => [g.label, g.blocks.length, filled(g.blocks)]),
    [
      ['Vuon muutos', 3, 3],
      ['Induktiojännite', 4, 4],
      ['Lenz', 4, 2],
      ['Yksiköt', 4, 3],
    ]
  );
});

test('pointBlockLayout leaves out 0-point criteria and keeps half points', () => {
  const layout = pointBlockLayout(3.5, 6, [criterion(0, 0, 'Bonus'), criterion(2, 1.5, 'A'), criterion(4, 2, 'B')]);
  assert.deepEqual(
    layout?.groups.map((g) => g.label),
    ['A', 'B']
  );
  assert.deepEqual(layout?.groups[0].blocks, ['full', 'half']);
});

test('pointBlockLayout falls back to one group when the criteria do not match the score', () => {
  // Allocations add up to 10, not 12.
  assert.deepEqual(
    pointBlockLayout(6, 12, [criterion(5, 3), criterion(5, 3)])?.groups.map((g) => g.blocks.length),
    [12]
  );
  // Allocations match but the earned points don't add up to the total: the total wins.
  const mismatch = pointBlockLayout(5, 6, [criterion(3, 3), criterion(3, 3)]);
  assert.equal(mismatch?.groups.length, 1);
  assert.equal(filled(mismatch!.groups[0].blocks), 5);
  // A single criterion is no grouping at all.
  assert.equal(pointBlockLayout(2, 6, [criterion(6, 2)])?.groups[0].label, undefined);
  // A criterion with a fractional allocation can't be drawn as blocks.
  assert.equal(pointBlockLayout(3, 6, [criterion(2.5, 1), criterion(3.5, 2)])?.groups.length, 1);
  // No criteria.
  assert.deepEqual(pointBlockLayout(4, 6)?.groups[0].blocks, ['full', 'full', 'full', 'full', 'empty', 'empty']);
});

test('pointBlockLayout gives no blocks for large or odd maximums', () => {
  assert.equal(pointBlockLayout(10, POINT_BLOCK_LIMIT + 1), null);
  assert.equal(pointBlockLayout(10, 0), null);
  assert.equal(pointBlockLayout(3, 7.5), null);
  assert.ok(pointBlockLayout(10, POINT_BLOCK_LIMIT));
});

test('criterionBlocks draws one criterion, or null when it cannot', () => {
  assert.deepEqual(criterionBlocks(criterion(3, 2)), ['full', 'full', 'empty']);
  assert.equal(criterionBlocks(criterion(0, 0)), null);
  assert.equal(criterionBlocks(criterion(1.5, 1)), null);
  assert.equal(criterionBlocks(criterion(POINT_BLOCK_LIMIT + 1, 1)), null);
});

test('gradePointBlocks uses the single task criteria of a saved grade', () => {
  const layout = gradePointBlocks(sample);
  assert.ok(layout);
  assert.equal(layout.max, 12);
  assert.equal(layout.earned, 12);
  const criteria = sample.tasks[0].criteriaChecklist ?? [];
  const sum = criteria.reduce((s, c) => s + c.pointsAllocated, 0);
  assert.equal(
    layout.groups.length,
    sum === 12 && criteria.length > 1 ? criteria.filter((c) => c.pointsAllocated > 0).length : 1
  );
  assert.equal(
    layout.groups.reduce((s, g) => s + filled(g.blocks), 0),
    12
  );
});
