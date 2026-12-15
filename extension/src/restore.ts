/**
 * T5: restoring a grade from the YO Grader server when the session cache has none (after a browser restart).
 * Pure helpers, so node tests can check them without a browser.
 */
import type { RevisionGradingResult } from '@contract/types';
import { MAX_IMAGES } from './images';

/** The `GET /api/revisions/by-task` path for one task; matches `ALLOWED_API_PATH`. */
export function byTaskPath(examKey: string, questionId: string): string {
  return `/api/revisions/by-task?examKey=${encodeURIComponent(examKey)}&questionId=${encodeURIComponent(questionId)}`;
}

/** What the content script knows about the task as it is on the page now. */
export interface CurrentAnswer {
  answerText: string;
  imageCount: number;
  hvpVersion?: string;
}

/**
 * True when a saved grade may not be for the answer on the page now: the answer text (compared trimmed, as the
 * server stores it) or the number of pasted images differs, or the HVP version changed. A grade saved before
 * contract 0.2.0 has no `submission`, so there is nothing to compare with: it counts as stale. The server counts
 * the images it received, and at most `MAX_IMAGES` are ever sent, so the page's count is capped at that.
 */
export function isStale(revision: RevisionGradingResult, current: CurrentAnswer): boolean {
  const submission = revision.submission;
  if (!submission) return true;
  if ((submission.answerText ?? '').trim() !== current.answerText.trim()) return true;
  if ((submission.imageCount ?? 0) !== Math.min(current.imageCount, MAX_IMAGES)) return true;
  if (submission.hvpVersion && current.hvpVersion && submission.hvpVersion !== current.hvpVersion) return true;
  return false;
}

/** The grade in the server's by-task answer, or null for a 404, an error or an unexpected shape. */
export function revisionFromByTask(json: unknown): RevisionGradingResult | null {
  const body = json as { success?: unknown; revision?: unknown } | null;
  if (!body || body.success !== true || !body.revision || typeof body.revision !== 'object') return null;
  const revision = body.revision as RevisionGradingResult;
  return Array.isArray(revision.tasks) ? revision : null;
}
