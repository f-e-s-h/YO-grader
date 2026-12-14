import { getTypedAnswerSystemPrompt, buildTypedAnswerUserPrompt } from '../prompts/loader';
import type { RevisionGradingResult } from '@contract/types';
import type { GradeTypedAnswerParams, GradingAttempt, ModelRequest, ProviderName } from './grading/types';
import { DeadlineExceededError, NO_API_KEY_MESSAGE } from './grading/errors';
import { callWithRetry } from './grading/retry';
import { robustJsonParse } from './grading/modelJson';
import { toGradingResult } from './grading/toGradingResult';
import { gradingAttempts } from './grading/attempts';

export type { GradeTypedAnswerParams, TypedAnswerImage, ModelRequest, GradingAttempt } from './grading/types';
export {
  formatFriendlyErrorMessage,
  TruncatedOutputError,
  DeadlineExceededError,
  ProviderHttpError,
} from './grading/errors';
export { callWithRetry } from './grading/retry';
export { robustJsonParse } from './grading/modelJson';
export { toGradingResult } from './grading/toGradingResult';
export { describeGradingSetup } from './grading/attempts';
export { normalizeErrorClass } from './grading/errorClass';

/**
 * One deadline for the whole cascade, retries and waits included. It stays under the extension's
 * polling timeout (4 minutes, POLL_TIMEOUT_MS in extension/src/content.ts), so a grade never shows
 * up in the app after the extension has given up on it.
 */
export const GRADING_DEADLINE_MS = 210_000;

export interface GradeOptions {
  /** The models to try; by default from the API keys in the environment. */
  attempts?: GradingAttempt[];
  /** Milliseconds for the whole cascade. */
  deadlineMs?: number;
  /** Tries per model on a retryable status, and the first backoff. */
  retries?: number;
  retryBaseDelayMs?: number;
}

/**
 * Grades ONE answer typed in a browser exam (e.g. Valkolakki.com) against that task's HVP text.
 * Input is plain text (equations as $LaTeX$) plus pasted screenshots, so the request is small.
 * Models are tried in order until one returns a complete, parseable grade; a truncated reply
 * counts as a failure. Every call gets an AbortSignal for the time left before the deadline.
 */
export async function gradeTypedAnswer(
  params: GradeTypedAnswerParams,
  options: GradeOptions = {}
): Promise<RevisionGradingResult> {
  const images = params.answerImages || [];
  const attempts = options.attempts ?? gradingAttempts(images.length > 0);
  if (attempts.length === 0) throw new Error(`${NO_API_KEY_MESSAGE}.`);
  const deadlineMs = options.deadlineMs ?? GRADING_DEADLINE_MS;
  const deadline = Date.now() + deadlineMs;

  const request: ModelRequest = {
    systemInstruction: getTypedAnswerSystemPrompt(params.subject, params.mathLevel, params.language || 'fi'),
    userPrompt: buildTypedAnswerUserPrompt({
      questionId: params.questionId,
      questionText: params.questionText,
      maxScore: params.maxScore,
      answerText: params.answerText,
      imageCount: images.length,
      hvpText: params.hvpText,
      hvpVersion: params.hvpVersion,
      examTitle: params.examTitle,
    }),
    images,
  };

  // When every model fails, the first provider's error is the one shown: a backup's own failure
  // (say, Gemini's free quota) would hide why the provider you chose didn't grade.
  const lastErrorByProvider = new Map<ProviderName, unknown>();
  for (const { provider, model, call } of attempts) {
    if (Date.now() >= deadline) throw new DeadlineExceededError(deadlineMs);
    let signal: AbortSignal | undefined;
    let callStartedAt = Date.now();
    try {
      console.log(`[gradeTypedAnswer] ${params.subject} ${params.questionId}: grading with ${model}...`);
      const responseText = await callWithRetry(
        () => {
          callStartedAt = Date.now();
          return call(request, (signal = AbortSignal.timeout(Math.max(1, deadline - Date.now()))));
        },
        options.retries ?? 2,
        options.retryBaseDelayMs ?? 2500,
        `gradeTypedAnswer (${model})`,
        { deadline }
      );
      // T3: the successful call alone, without earlier tries' retry waits.
      const durationMs = Date.now() - callStartedAt;
      if (!responseText) throw new Error(`Model ${model} returned an empty response.`);

      const parsed = robustJsonParse<any>(responseText);
      if (!parsed || typeof parsed !== 'object') {
        throw new Error(`Model ${model} output was not valid structured JSON.`);
      }
      return toGradingResult(parsed, params, responseText, { provider, model, durationMs });
    } catch (err: any) {
      if (signal?.aborted || Date.now() >= deadline) throw new DeadlineExceededError(deadlineMs, { cause: err });
      lastErrorByProvider.set(provider, err);
      console.warn(`[gradeTypedAnswer] Model ${model} failed, cascading to next tier...`, err?.message || err);
    }
  }
  throw lastErrorByProvider.get(attempts[0].provider);
}
