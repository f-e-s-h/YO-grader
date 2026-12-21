import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dropLeaving, initialRows, mergeRows, settleEntering } from './animatedList';

const key = (s: string) => s;
const view = (rows: ReturnType<typeof initialRows<string>>) => rows.map((r) => `${r.key}:${r.state}:${r.index}`);

test('a first render shows every item without animation', () => {
  assert.deepEqual(view(initialRows(['a', 'b'], key)), ['a:shown:0', 'b:shown:1']);
});

test('a gone item stays at its place, leaving; the others take their new positions', () => {
  const rows = mergeRows(initialRows(['a', 'b', 'c', 'd'], key), ['b', 'c', 'd', 'e'], key);
  assert.deepEqual(view(rows), ['a:leave:0', 'b:shown:0', 'c:shown:1', 'd:shown:2', 'e:enter:3']);
  assert.deepEqual(view(settleEntering(rows)), ['a:leave:0', 'b:shown:0', 'c:shown:1', 'd:shown:2', 'e:shown:3']);
  assert.deepEqual(view(dropLeaving(settleEntering(rows))), ['b:shown:0', 'c:shown:1', 'd:shown:2', 'e:shown:3']);
});

test('a leaving item in the middle keeps its place', () => {
  const rows = mergeRows(initialRows(['a', 'b', 'c'], key), ['a', 'c'], key);
  assert.deepEqual(view(rows), ['a:shown:0', 'b:leave:1', 'c:shown:1']);
});

test('rows already leaving are dropped by the next change; an item that comes back enters again', () => {
  const first = mergeRows(initialRows(['a', 'b'], key), ['b'], key);
  const second = mergeRows(first, ['a', 'b'], key);
  assert.deepEqual(view(second), ['a:enter:0', 'b:shown:1']);
});

test('a reorder only moves rows', () => {
  assert.deepEqual(view(mergeRows(initialRows(['a', 'b'], key), ['b', 'a'], key)), ['b:shown:0', 'a:shown:1']);
});
