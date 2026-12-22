import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { paletteFor, paletteVars } from '@domain/palettes';
import { applyLook, BOOT_STORAGE_KEY, DEFAULT_LOOK, isDark, loadLook, LOOK_STORAGE_KEY, saveLook } from './look';

function fakeStorage() {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
}

test('the look is saved and read back; unknown parts fall back one by one', () => {
  const storage = fakeStorage();
  assert.deepEqual(loadLook(storage), DEFAULT_LOOK);
  saveLook(storage, { style: 'cobalt', mode: 'dark', background: 'black' });
  assert.deepEqual(loadLook(storage), { style: 'cobalt', mode: 'dark', background: 'black' });
  storage.store.set(LOOK_STORAGE_KEY, '{"style":"neon","mode":"dark"}');
  assert.deepEqual(loadLook(storage), { ...DEFAULT_LOOK, mode: 'dark' });
  storage.store.set(LOOK_STORAGE_KEY, 'not json');
  assert.deepEqual(loadLook(storage), DEFAULT_LOOK);
  assert.deepEqual(loadLook(undefined), DEFAULT_LOOK);
});

test('auto follows the system; light and dark do not', () => {
  assert.equal(isDark('auto', true), true);
  assert.equal(isDark('auto', false), false);
  assert.equal(isDark('light', true), false);
  assert.equal(isDark('dark', false), true);
});

test('applying a look sets every colour, color-scheme and the ground the next load starts on', () => {
  const vars = new Map<string, string>();
  const root = {
    style: {
      colorScheme: '',
      setProperty: (k: string, v: string) => void vars.set(k, v),
      removeProperty: () => '',
    },
  } as unknown as HTMLElement;
  const storage = fakeStorage();
  applyLook(root, { style: 'calculator', mode: 'dark', background: 'soft' }, true, storage);
  const palette = paletteFor('calculator', true, 'soft');
  assert.deepEqual(Object.fromEntries(vars), paletteVars(palette));
  assert.equal(root.style.colorScheme, 'dark');
  assert.equal(storage.store.get(BOOT_STORAGE_KEY), palette.ground);
});

test('index.css starts with the Graphite style in light, and index.html reads the saved ground', () => {
  const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');
  for (const [name, value] of Object.entries(paletteVars(paletteFor('graphite', false))))
    assert.ok(css.includes(`${name}: ${value};`), `${name}: ${value}`);
  assert.ok(readFileSync(new URL('../index.html', import.meta.url), 'utf8').includes(BOOT_STORAGE_KEY));
});
