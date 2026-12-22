import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { paletteFor, paletteVars } from '@domain/palettes';
import {
  applyLook,
  BOOT_STORAGE_KEY,
  DEFAULT_LOOK,
  loadLook,
  Look,
  LOOK_STORAGE_KEY,
  pickBackground,
  saveLook,
  setAuto,
  shownBackground,
} from './look';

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
  const look: Look = { accent: 'own', hue: 300, background: 'black', auto: false, dark: 'black' };
  saveLook(storage, look);
  assert.deepEqual(loadLook(storage), look);
  storage.store.set(LOOK_STORAGE_KEY, '{"accent":"neon","hue":"red","background":"black","auto":1}');
  assert.deepEqual(loadLook(storage), { ...DEFAULT_LOOK, background: 'black' });
  storage.store.set(LOOK_STORAGE_KEY, 'not json');
  assert.deepEqual(loadLook(storage), DEFAULT_LOOK);
  assert.deepEqual(loadLook(undefined), DEFAULT_LOOK);
});

test('following the computer: light by day, the dark background picked last by night', () => {
  const look: Look = { ...DEFAULT_LOOK, auto: true, dark: 'black' };
  assert.equal(shownBackground(look, false), 'light');
  assert.equal(shownBackground(look, true), 'black');
  assert.equal(shownBackground({ ...look, auto: false, background: 'tinted' }, false), 'tinted');
});

test('picking a background shows it at once and remembers the dark one', () => {
  const black = pickBackground(DEFAULT_LOOK, 'black');
  assert.equal(black.auto, false);
  assert.equal(shownBackground(black, false), 'black');
  const light = pickBackground(black, 'light');
  assert.equal(shownBackground(light, true), 'light');
  assert.equal(light.dark, 'black', 'following the computer again uses black');
  assert.equal(shownBackground(setAuto(light, true, true), true), 'black');
});

test('turning "follow the computer" off changes nothing on the screen', () => {
  const look: Look = { ...DEFAULT_LOOK, auto: true, background: 'light', dark: 'tinted' };
  assert.equal(shownBackground(setAuto(look, false, true), true), 'tinted');
  assert.equal(shownBackground(setAuto(look, false, false), false), 'light');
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
  const look: Look = { ...DEFAULT_LOOK, accent: 'blue' };
  applyLook(root, look, 'tinted', storage);
  const palette = paletteFor(look, 'tinted');
  assert.deepEqual(Object.fromEntries(vars), paletteVars(palette));
  assert.equal(root.style.colorScheme, 'dark');
  assert.equal(storage.store.get(BOOT_STORAGE_KEY), palette.ground);
  applyLook(root, look, 'light', storage);
  assert.equal(root.style.colorScheme, 'light');
});

test('index.css starts with orange on light, and index.html reads the saved ground', () => {
  const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');
  for (const [name, value] of Object.entries(paletteVars(paletteFor(DEFAULT_LOOK, 'light'))))
    assert.ok(css.includes(`${name}: ${value};`), `${name}: ${value}`);
  assert.ok(readFileSync(new URL('../index.html', import.meta.url), 'utf8').includes(BOOT_STORAGE_KEY));
});
