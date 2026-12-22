import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeProviders, readHealth } from './health';
import { fi } from '../i18n/fi';
import { en } from '../i18n/en';

test('readHealth: the 0.2.0 payload', () => {
  assert.deepEqual(readHealth({ status: 'ok', version: '0.2.0', providers: { deepseek: true, gemini: false } }), {
    version: '0.2.0',
    providers: { deepseek: true, gemini: false },
  });
});

test('readHealth: an older server is "unknown", not "no keys"; anything else is no answer', () => {
  assert.deepEqual(readHealth({ status: 'ok', timestamp: '2026-01-01T00:00:00Z' }), { version: null, providers: null });
  assert.equal(readHealth({ status: 'down' }), null);
  assert.equal(readHealth(null), null);
  assert.equal(readHealth('ok'), null);
});

test('readHealth: only booleans are read from providers', () => {
  const summary = readHealth({ status: 'ok', version: '1', providers: { deepseek: 'sk-secret', gemini: 1 } });
  assert.deepEqual(summary?.providers, { deepseek: false, gemini: false });
});

test('describeProviders: Gemini is shown only while its key is set (T25)', () => {
  assert.deepEqual(describeProviders({ deepseek: true, gemini: false }), {
    rows: [{ name: 'DeepSeek', value: true }],
    note: 'deepseek',
  });
  assert.deepEqual(describeProviders({ deepseek: false, gemini: false }), {
    rows: [{ name: 'DeepSeek', value: false }],
    note: 'none',
  });
  assert.deepEqual(describeProviders(null), { rows: [{ name: 'DeepSeek', value: null }], note: null });
  assert.deepEqual(describeProviders({ deepseek: true, gemini: true }), {
    rows: [
      { name: 'DeepSeek', value: true },
      { name: 'Gemini', value: true },
    ],
    note: 'both',
  });
  // A friend who grades with Gemini only still sees that grading works.
  assert.deepEqual(describeProviders({ deepseek: false, gemini: true }), {
    rows: [
      { name: 'DeepSeek', value: false },
      { name: 'Gemini', value: true },
    ],
    note: 'gemini',
  });
});

test('without a Gemini key the Setup texts name DeepSeek only (T25)', () => {
  for (const { setup } of [fi, en]) {
    assert.match(setup.providers.note.none, /`DEEPSEEK_API_KEY`/);
    for (const text of [setup.providers.intro, setup.providers.note.none, setup.providers.note.deepseek])
      assert.doesNotMatch(text, /gemini/i);
  }
});
