import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readHealth } from './health';
import { fi } from '../i18n/fi';
import { en } from '../i18n/en';

test('readHealth: the 0.2.0 payload', () => {
  assert.deepEqual(readHealth({ status: 'ok', version: '0.2.0', providers: { deepseek: true, gemini: false } }), {
    version: '0.2.0',
    providers: { deepseek: true },
    installKind: null,
  });
  assert.equal(readHealth({ status: 'ok', version: '0.4.0', installKind: 'portable' })?.installKind, 'portable');
});

test('readHealth: an older server is "unknown", not "no keys"; anything else is no answer', () => {
  assert.deepEqual(readHealth({ status: 'ok', timestamp: '2026-01-01T00:00:00Z' }), {
    version: null,
    providers: null,
    installKind: null,
  });
  assert.equal(readHealth({ status: 'down' }), null);
  assert.equal(readHealth(null), null);
  assert.equal(readHealth('ok'), null);
});

test('readHealth: only booleans are read from providers', () => {
  const summary = readHealth({ status: 'ok', version: '1', providers: { deepseek: 'sk-secret', gemini: 1 } });
  assert.deepEqual(summary?.providers, { deepseek: false });
});

test('T25, T12: the Setup texts name DeepSeek only, and send nobody to edit .env by hand', () => {
  for (const t of [fi, en]) {
    const p = t.setup.providers;
    const texts = Object.values(p).map((text) => (typeof text === 'function' ? text('5 $') : text));
    assert.doesNotMatch(texts.join('\n'), /gemini/i);
    assert.match(p.none, /DeepSeek/);
    assert.doesNotMatch(p.none + p.invalid + p.rejected, /\.env|DEEPSEEK_API_KEY/);
  }
});
