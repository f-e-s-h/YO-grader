import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INSTALL_KIND_STORAGE_KEY, lastInstallKind, onInstallKindChange, rememberInstallKind } from './installKind';
import { fi } from '../i18n/fi';
import { en } from '../i18n/en';
import type { Install } from '../i18n/install';

function memoryStorage() {
  const data: Record<string, string> = {};
  return {
    data,
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => void (data[key] = value),
    removeItem: (key: string) => void delete data[key],
  };
}

test('U10: the last answer is remembered, and listeners hear only real changes', () => {
  const storage = memoryStorage();
  let changes = 0;
  const stop = onInstallKindChange(() => changes++);
  assert.equal(lastInstallKind(storage), null, 'nothing seen yet');
  rememberInstallKind('portable', storage);
  rememberInstallKind('portable', storage);
  assert.equal(lastInstallKind(storage), 'portable');
  assert.equal(changes, 1);
  rememberInstallKind(undefined, storage); // a server from before 0.4.0
  assert.equal(lastInstallKind(storage), null);
  assert.ok(!(INSTALL_KIND_STORAGE_KEY in storage.data));
  assert.equal(changes, 2);
  stop();
  rememberInstallKind('source', storage);
  assert.equal(changes, 2);
});

test('U10: storage that fails means unknown, not an error', () => {
  const fail = () => {
    throw new Error('SecurityError');
  };
  const blocked = { getItem: fail, setItem: fail, removeItem: fail };
  rememberInstallKind('portable', blocked);
  assert.equal(lastInstallKind(blocked), null);
});

/** Every text that depends on the install, joined. */
const texts = (t: typeof fi, install: Install) =>
  [
    t.load.errorBody(install),
    t.setup.server.down(install),
    ...t.empty.steps(install),
    t.empty.more(install),
    ...t.setup.extension.steps(install),
    t.setup.extension.update(install),
  ].join('\n');

test('U10: a portable copy never sees git steps, a git checkout never sees the .bat, unknown sees both', () => {
  for (const t of [fi, en]) {
    for (const text of [t.load.errorBody, t.setup.server.down]) {
      assert.match(text('portable'), /`Start YO Grader\.bat`/);
      assert.match(text('source'), /`npm run dev`/);
      assert.match(text(null), /`Start YO Grader\.bat` (tai|or) `npm run dev`/);
    }
    assert.doesNotMatch(texts(t, 'portable'), /npm|extension\/dist|README\.md/);
    assert.match(texts(t, 'portable'), /`extension`/);
    assert.doesNotMatch(texts(t, 'source'), /\.bat|LUE MINUT|`extension`/);
    assert.match(texts(t, 'source'), /`extension\/dist`/);
    assert.match(texts(t, null), /`extension`[^]*`extension\/dist`/);
  }
});

test('U10: Setup no longer asks for the extension ID, but still says how to test the connection', () => {
  for (const { setup } of [fi, en]) {
    const all = [...setup.extension.steps(null), setup.extension.testNote, setup.extension.update(null)].join('\n');
    assert.doesNotMatch(all, /EXTENSION_ID/);
    assert.match(setup.extension.testNote, /YO ✓/);
  }
});
