import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linePath, placeByTime, placeEvenly } from './chartGeometry';

const box = { width: 100, height: 50, padding: 5 };

test('placeEvenly: left to right, 0 % at the bottom and 100 % at the top', () => {
  assert.deepEqual(placeEvenly([0, 50, 100], box), [
    { x: 5, y: 45 },
    { x: 50, y: 25 },
    { x: 95, y: 5 },
  ]);
});

test('placeEvenly: one value in the middle; out-of-range values clamped', () => {
  assert.deepEqual(placeEvenly([40], box, 0, 80), [{ x: 50, y: 25 }]);
  assert.deepEqual(placeEvenly([-10, 200], box), [
    { x: 5, y: 45 },
    { x: 95, y: 5 },
  ]);
});

test('placeByTime: x follows the dates; unreadable or equal dates fall back to even spacing', () => {
  const xs = placeByTime(
    [
      { date: '2026-01-01', value: 0 },
      { date: '2026-01-02', value: 0 },
      { date: '2026-01-11', value: 0 },
    ],
    box
  ).map((p) => p.x);
  assert.deepEqual(xs, [5, 14, 95]);
  const even = placeByTime(
    [
      { date: 'nope', value: 0 },
      { date: '2026-01-02', value: 0 },
      { date: '2026-01-11', value: 0 },
    ],
    box
  ).map((p) => p.x);
  assert.deepEqual(even, [5, 50, 95]);
  const same = placeByTime(
    [
      { date: '2026-01-02', value: 0 },
      { date: '2026-01-02', value: 0 },
    ],
    box
  ).map((p) => p.x);
  assert.deepEqual(same, [5, 95]);
});

test('linePath', () => {
  assert.equal(linePath([]), '');
  assert.equal(
    linePath([
      { x: 1, y: 2 },
      { x: 3, y: 4 },
    ]),
    'M1 2 L3 4'
  );
});
