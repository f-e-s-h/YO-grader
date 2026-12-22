import { GEMINI_MODELS, callGemini } from '../providers/gemini';
import { deepSeekModelsFor, callDeepSeek } from '../providers/deepseek';
import type { GradingAttempt } from './types';

/**
 * The models to try, in order, for one answer. DeepSeek comes first when its key is set; Gemini is
 * the backup, or the only provider when only its key is set. Gemini is benched (T25): no new work goes into it, but
 * it keeps grading for whoever has its key set.
 */
export function gradingAttempts(hasImages: boolean, env: NodeJS.ProcessEnv = process.env): GradingAttempt[] {
  const attempts: GradingAttempt[] = [];
  if (env.DEEPSEEK_API_KEY) {
    for (const model of deepSeekModelsFor(hasImages)) {
      attempts.push({ provider: 'DeepSeek', model, call: (request, signal) => callDeepSeek(model, request, signal) });
    }
  }
  if (env.GEMINI_API_KEY) {
    for (const model of GEMINI_MODELS) {
      attempts.push({ provider: 'Gemini', model, call: (request, signal) => callGemini(model, request, signal) });
    }
  }
  return attempts;
}

/** One line for the server log at startup: which provider grades, and which is the backup. Gemini is "benched" (T25). */
export function describeGradingSetup(env: NodeJS.ProcessEnv = process.env): string {
  const providers = [...new Set(gradingAttempts(false, env).map((a) => a.provider))].map((provider) =>
    provider === 'Gemini' ? 'Gemini (benched)' : provider
  );
  if (providers.length === 0) return 'No AI API key set: add DEEPSEEK_API_KEY to .env.';
  return `Grading with ${providers[0]}${providers[1] ? `, ${providers[1]} as backup` : ''}.`;
}
