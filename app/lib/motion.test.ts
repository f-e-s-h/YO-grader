import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pointBlockLayout } from '@domain/pointBlocks';
import {
  DEFAULT_MOTION,
  LANDING_TIMING,
  MOTION_STORAGE_KEY,
  effectiveMotion,
  landingMode,
  landingSchedule,
  loadMotion,
  saveMotion,
  shownValue,
  delaySchedule,
} from './motion';

const criterion = (pointsAllocated: number, pointsEarned: number) => ({
  criterion: 'c',
  pointsAllocated,
  pointsEarned,
  status: 'partial' as const,
  feedback: '',
});

test('the motion setting is saved and read back; anything else gives the default', () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) };
  assert.equal(loadMotion(storage), DEFAULT_MOTION);
  saveMotion(storage, 'subtle');
  assert.equal(store.get(MOTION_STORAGE_KEY), 'subtle');
  assert.equal(loadMotion(storage), 'subtle');
  store.set(MOTION_STORAGE_KEY, 'wild');
  assert.equal(loadMotion(storage), DEFAULT_MOTION);
  assert.equal(
    loadMotion({
      getItem: () => {
        throw new Error('blocked');
      },
    }),
    DEFAULT_MOTION
  );
  assert.equal(loadMotion(undefined), DEFAULT_MOTION);
});

test('the system Reduce motion setting turns motion off whatever is saved', () => {
  assert.equal(effectiveMotion('full', true), 'off');
  assert.equal(effectiveMotion('subtle', false), 'subtle');
});

test('landingMode: full keeps the wish, subtle never pops, off never moves', () => {
  assert.equal(landingMode('signature', 'full'), 'signature');
  assert.equal(landingMode('subtle', 'full'), 'subtle');
  assert.equal(landingMode('signature', 'subtle'), 'subtle');
  assert.equal(landingMode('signature', 'off'), 'none');
});

test('a subtle landing fills the earned blocks one after another', () => {
  const layout = pointBlockLayout(2.5, 4)!;
  const schedule = landingSchedule(layout, 'subtle');
  const { perBlock, duration } = LANDING_TIMING.subtle;
  assert.deepEqual(
    schedule.groups[0].map((b) => [b.block, b.delay]),
    [
      ['full', 0],
      ['full', perBlock],
      ['half', 2 * perBlock],
      ['empty', 0],
    ]
  );
  assert.equal(schedule.end, 2 * perBlock + duration);
  assert.equal(schedule.popAt, schedule.end - LANDING_TIMING.popLead);
  assert.deepEqual(
    schedule.steps.map((s) => s.value),
    [1, 1, 0.5]
  );
});

test('a signature landing pauses between criteria', () => {
  const layout = pointBlockLayout(3, 6, [criterion(3, 2), criterion(3, 1)])!;
  const schedule = landingSchedule(layout, 'signature');
  const { perBlock, perGroup } = LANDING_TIMING.signature;
  assert.deepEqual(
    schedule.groups.map((g) => g.map((b) => b.delay)),
    [
      [0, perBlock, 0],
      [2 * perBlock + perGroup, 0, 0],
    ]
  );
});

test('shownValue counts the blocks that are half in, and reaches the total at the end', () => {
  const layout = pointBlockLayout(7, 12)!;
  const schedule = landingSchedule(layout, 'signature');
  assert.equal(shownValue(schedule, 0), 0);
  assert.equal(shownValue(schedule, schedule.end), 7);
  const mid = schedule.steps[3].at;
  assert.equal(shownValue(schedule, mid), 4);
});

test('delaySchedule starts the same landing later', () => {
  const schedule = landingSchedule(pointBlockLayout(2, 3)!, 'subtle');
  const later = delaySchedule(schedule, 300);
  assert.deepEqual(
    later.groups[0].map((b) => b.delay),
    [300, 300 + LANDING_TIMING.subtle.perBlock, 0]
  );
  assert.equal(later.end, schedule.end + 300);
  assert.equal(shownValue(later, schedule.steps[0].at), 0);
  assert.equal(shownValue(later, later.end), 2);
  assert.equal(delaySchedule(schedule, 0), schedule);
});

test('no landing: no delays, no steps', () => {
  const schedule = landingSchedule(pointBlockLayout(5, 6)!, 'none');
  assert.equal(schedule.end, 0);
  assert.deepEqual(schedule.steps, []);
  assert.ok(schedule.groups[0].every((b) => b.delay === 0));
});
