import { deepSeekModelsFor, callDeepSeek } from '../providers/deepseek';
import { SETUP_URL } from './errors';
import type { GradingAttempt } from './types';

/** The models to try, in order, for one answer. Empty when no DeepSeek key is set. */
export function gradingAttempts(hasImages: boolean, env: NodeJS.ProcessEnv = process.env): GradingAttempt[] {
  if (!env.DEEPSEEK_API_KEY) return [];
  return deepSeekModelsFor(hasImages).map((model) => ({
    provider: 'DeepSeek',
    model,
    call: (request, signal) => callDeepSeek(model, request, signal),
  }));
}

/** One line for the server log at startup. Says so when `.env` still has a Gemini key, which nothing reads (T25). */
export function describeGradingSetup(env: NodeJS.ProcessEnv = process.env): string {
  const setup = env.DEEPSEEK_API_KEY
    ? 'Grading with DeepSeek.'
    : `No AI API key set: add your DeepSeek key at ${SETUP_URL}`;
  return env.GEMINI_API_KEY ? `${setup} (GEMINI_API_KEY is no longer used.)` : setup;
}
