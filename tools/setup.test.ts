/** The pure helpers of tools/setup.mjs (npm run setup, T10). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keysWithValues, nodeMajor } from './setup.mjs';

test('nodeMajor reads the major version', () => {
  assert.equal(nodeMajor('v22.23.5'), 22);
  assert.equal(nodeMajor('v18.0.0'), 18);
  assert.equal(nodeMajor('20.1.0'), 20);
  assert.ok(Number.isNaN(nodeMajor('unknown')));
});

test('keysWithValues names the keys that have a value, never the values', () => {
  assert.deepEqual(keysWithValues('DEEPSEEK_API_KEY=""\nEXTENSION_ID=""'), []);
  assert.deepEqual(keysWithValues('DEEPSEEK_API_KEY="sk-1"\r\nEXTENSION_ID=""'), ['DEEPSEEK_API_KEY']);
  assert.deepEqual(keysWithValues("DEEPSEEK_API_KEY='abc' # mine"), ['DEEPSEEK_API_KEY']);
  // T25: a Gemini key doesn't grade any more, so setup still asks for the DeepSeek one.
  assert.deepEqual(keysWithValues('GEMINI_API_KEY="abc"'), []);
  assert.deepEqual(keysWithValues('# DEEPSEEK_API_KEY="sk-1"\nDEEPSEEK_API_KEY= # empty'), []);
  assert.deepEqual(keysWithValues('EXTENSION_ID="abc"'), []);
});
