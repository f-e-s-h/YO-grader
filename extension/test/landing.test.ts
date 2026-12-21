/** Node tests for how a grade's point blocks land in the panel, and the motion setting. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pointBlockLayout } from '@domain/pointBlocks';
import { LANDING_TIMING, effectiveMotion, landing, landingMode } from '../src/landing';

const criterion = (pointsAllocated: number, pointsEarned: number) => ({
  criterion: 'c',
  pointsAllocated,
  pointsEarned,
  status: 'partial' as const,
  feedback: '',
});

test('a motion level limits the landing: full keeps it, subtle is always subtle, off is none', () => {
  assert.equal(landingMode('signature', 'full'), 'signature');
  assert.equal(landingMode('subtle', 'full'), 'subtle');
  assert.equal(landingMode('signature', 'subtle'), 'subtle');
  assert.equal(landingMode('signature', 'off'), 'none');
  assert.equal(landingMode('none', 'full'), 'none');
});

test("the system's Reduce motion turns motion off; an unknown saved value gives full", () => {
  assert.equal(effectiveMotion('subtle', false), 'subtle');
  assert.equal(effectiveMotion('full', true), 'off');
  assert.equal(effectiveMotion(undefined, false), 'full');
  assert.equal(effectiveMotion('wild', false), 'full');
});

test('a signature landing fills block by block and pauses between criteria; empty blocks stay put', () => {
  const layout = pointBlockLayout(3, 5, [criterion(2, 2), criterion(3, 1)]);
  const { perBlock, perGroup, duration } = LANDING_TIMING.signature;
  const result = landing(layout, 'signature');
  assert.deepEqual(
    result.groups.map((g) => g.map((b) => b.delay)),
    [
      [0, perBlock],
      [2 * perBlock + perGroup, 0, 0],
    ]
  );
  assert.equal(result.end, 2 * perBlock + perGroup + duration);
  assert.equal(result.popAt, result.end - LANDING_TIMING.popLead);
});

test('a subtle landing has no pause between criteria; none animates nothing', () => {
  const layout = pointBlockLayout(3, 5, [criterion(2, 2), criterion(3, 1)]);
  assert.deepEqual(
    landing(layout, 'subtle').groups.map((g) => g.map((b) => b.delay)),
    [
      [0, 32],
      [64, 0, 0],
    ]
  );
  const none = landing(layout, 'none');
  assert.ok(none.groups.flat().every((b) => b.delay === 0));
  assert.equal(none.end, 0);
  assert.equal(none.popAt, 0);
});
