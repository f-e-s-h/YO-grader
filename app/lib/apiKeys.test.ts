import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatBalance, isLowBalance, readApiKeysResponse } from './apiKeys';

test('T12: reads the key state, and tells a rejected key from other errors', () => {
  const key = { provider: 'DeepSeek', set: true, result: 'ok' } as const;
  assert.deepEqual(readApiKeysResponse(200, { success: true, keys: [key] }), { ok: true, key });
  assert.deepEqual(readApiKeysResponse(400, { success: false, error: 'no' }), {
    ok: false,
    error: 'no',
    rejected: true,
  });
  assert.deepEqual(readApiKeysResponse(500, { success: false, error: 'disk' }), {
    ok: false,
    error: 'disk',
    rejected: false,
  });
  for (const body of [null, 'x', {}, { success: true }, { success: true, keys: [] }]) {
    assert.deepEqual(readApiKeysResponse(404, body), { ok: false, error: 'HTTP 404', rejected: false });
  }
});

test('T12: the low-balance limit depends on the currency', () => {
  assert.ok(isLowBalance({ amount: 0.99, currency: 'USD' }));
  assert.ok(!isLowBalance({ amount: 1, currency: 'USD' }));
  assert.ok(isLowBalance({ amount: 5, currency: 'CNY' }));
  assert.ok(!isLowBalance({ amount: 0.5, currency: 'XYZ' }));
  assert.ok(!isLowBalance(undefined));
});

test('T12: the balance in the language of the page', () => {
  assert.match(formatBalance({ amount: 5.32, currency: 'USD' }, 'fi-FI'), /^5,32\s\$$/);
  assert.equal(formatBalance({ amount: 5.32, currency: 'USD' }, 'en-GB'), '$5.32');
  assert.equal(formatBalance({ amount: 5.32, currency: 'not a code' }, 'en-GB'), '5.32 not a code');
});
