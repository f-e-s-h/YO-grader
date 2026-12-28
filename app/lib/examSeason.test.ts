/** T20: the spring / fall choice is kept in the browser. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXAM_SEASON_STORAGE_KEY, savedSeason, saveSeason } from './examSeason';

test('T20: the date decides until a season is chosen, also when storage is blocked or holds junk', () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => values.set(k, v),
  };
  const december = new Date(2026, 11, 28);
  assert.equal(savedSeason(december, storage), 'spring');
  saveSeason('fall', storage);
  assert.equal(savedSeason(december, storage), 'fall');
  values.set(EXAM_SEASON_STORAGE_KEY, 'winter');
  assert.equal(savedSeason(december, storage), 'spring');
  const blocked = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
  };
  saveSeason('fall', blocked);
  assert.equal(savedSeason(december, blocked), 'spring');
});
