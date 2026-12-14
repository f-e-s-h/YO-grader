import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readHealth } from './health';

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
