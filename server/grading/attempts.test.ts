import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeGradingSetup, gradingAttempts } from './attempts';
import { deepSeekLightModel } from '../providers/deepseek';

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

test('L16: .env can replace the models, separately for text and for screenshots', () => {
  const models = (hasImages: boolean, env: NodeJS.ProcessEnv) =>
    gradingAttempts(hasImages, { DEEPSEEK_API_KEY: 'a', ...env }).map((a) => a.model);
  assert.deepEqual(models(false, { DEEPSEEK_MODELS: ' new-pro, new-flash,, new-pro ' }), ['new-pro', 'new-flash']);
  assert.deepEqual(models(true, { DEEPSEEK_MODELS: 'new-pro' }), ['deepseek-flash'], 'new-pro may not see images');
  assert.deepEqual(models(true, { DEEPSEEK_IMAGE_MODELS: 'new-vision' }), ['new-vision']);
  for (const empty of ['', ' , ', 'two words']) {
    assert.deepEqual(models(false, { DEEPSEEK_MODELS: empty }), ['deepseek-v4-pro', 'deepseek-flash'], empty);
  }
  assert.equal(deepSeekLightModel({}), 'deepseek-flash');
  assert.equal(deepSeekLightModel({ DEEPSEEK_MODELS: 'new-pro,new-flash' }), 'new-flash');
  assert.equal(
    describeGradingSetup({ DEEPSEEK_API_KEY: 'a', DEEPSEEK_MODELS: 'new-pro' }),
    'Grading with DeepSeek (models from .env: new-pro; with screenshots: deepseek-flash).'
  );
});
