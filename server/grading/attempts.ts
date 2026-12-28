import { deepSeekModelsFor, callDeepSeek } from '../providers/deepseek';
import { SETUP_URL } from './errors';
import type { GradingAttempt } from './types';

/** The models to try, in order, for one answer. Empty when no DeepSeek key is set. */
export function gradingAttempts(hasImages: boolean, env: NodeJS.ProcessEnv = process.env): GradingAttempt[] {
  if (!env.DEEPSEEK_API_KEY) return [];
  return deepSeekModelsFor(hasImages, env).map((model) => ({
    provider: 'DeepSeek',
    model,
    call: (request, signal) => callDeepSeek(model, request, signal),
  }));
}

/** L16: names the models when `.env` replaces the built-in ones. */
function customModels(env: NodeJS.ProcessEnv): string {
  if (!env.DEEPSEEK_MODELS?.trim() && !env.DEEPSEEK_IMAGE_MODELS?.trim()) return '';
  const [text, images] = [false, true].map((hasImages) => deepSeekModelsFor(hasImages, env).join(', '));
  return ` (models from .env: ${text}; with screenshots: ${images})`;
}

/** One line for the server log at startup. Says so when `.env` still has a Gemini key, which nothing reads (T25). */
export function describeGradingSetup(env: NodeJS.ProcessEnv = process.env): string {
  const setup = env.DEEPSEEK_API_KEY
    ? `Grading with DeepSeek${customModels(env)}.`
    : `No AI API key set: add your DeepSeek key at ${SETUP_URL}`;
  return env.GEMINI_API_KEY ? `${setup} (GEMINI_API_KEY is no longer used.)` : setup;
}
