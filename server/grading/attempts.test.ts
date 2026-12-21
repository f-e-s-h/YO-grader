import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeGradingSetup, gradingAttempts } from './attempts';

const providers = (env: NodeJS.ProcessEnv) => [...new Set(gradingAttempts(false, env).map((a) => a.provider))];

test('T25: a Gemini key still puts Gemini in the cascade, after DeepSeek or alone', () => {
  assert.deepEqual(providers({ DEEPSEEK_API_KEY: 'a', GEMINI_API_KEY: 'b' }), ['DeepSeek', 'Gemini']);
  assert.deepEqual(providers({ GEMINI_API_KEY: 'b' }), ['Gemini']);
  assert.deepEqual(providers({ DEEPSEEK_API_KEY: 'a', GEMINI_API_KEY: '' }), ['DeepSeek']);
});

test('T25: the startup line calls Gemini benched, and names it only when its key is set', () => {
  assert.equal(describeGradingSetup({ DEEPSEEK_API_KEY: 'a' }), 'Grading with DeepSeek.');
  assert.equal(
    describeGradingSetup({ DEEPSEEK_API_KEY: 'a', GEMINI_API_KEY: 'b' }),
    'Grading with DeepSeek, Gemini (benched) as backup.'
  );
  assert.equal(describeGradingSetup({ GEMINI_API_KEY: 'b' }), 'Grading with Gemini (benched).');
  assert.equal(describeGradingSetup({}), 'No AI API key set: add DEEPSEEK_API_KEY to .env.');
});
