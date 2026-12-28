import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeGradingSetup, gradingAttempts } from './attempts';

test('T25: only a DeepSeek key gives models to try; a Gemini key is ignored', () => {
  const models = (env: NodeJS.ProcessEnv) => gradingAttempts(false, env).map((a) => `${a.provider} ${a.model}`);
  const deepseek = ['DeepSeek deepseek-v4-pro', 'DeepSeek deepseek-flash'];
  assert.deepEqual(models({ DEEPSEEK_API_KEY: 'a' }), deepseek);
  assert.deepEqual(models({ DEEPSEEK_API_KEY: 'a', GEMINI_API_KEY: 'b' }), deepseek);
  assert.deepEqual(models({ GEMINI_API_KEY: 'b' }), []);
});

test('T25: the startup line says when a Gemini key is no longer used', () => {
  assert.equal(describeGradingSetup({ DEEPSEEK_API_KEY: 'a' }), 'Grading with DeepSeek.');
  assert.equal(describeGradingSetup({}), 'No AI API key set: add your DeepSeek key at http://localhost:3000/#/setup');
  assert.equal(
    describeGradingSetup({ GEMINI_API_KEY: 'b' }),
    'No AI API key set: add your DeepSeek key at http://localhost:3000/#/setup (GEMINI_API_KEY is no longer used.)'
  );
});
