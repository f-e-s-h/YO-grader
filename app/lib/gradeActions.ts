/** T13, T17: correcting a grade's score and grading its answer again, from the grade page. */
import type { CorrectionRequest, RevisionGradingResult } from '@contract/types';

export type GradeActionResult = { ok: true; grade: RevisionGradingResult } | { ok: false; error: string };

/** "4,5" or "4.5" → 4.5, when it is a score from 0 to `max` with at most one decimal; else null. */
export function parsePoints(text: string, max: number): number | null {
  const match = text.trim().match(/^\d+(?:[.,]\d)?$/);
  if (!match) return null;
  const points = Number(match[0].replace(',', '.'));
  return points <= max ? points : null;
}

/** Whether the grade's answer was saved whole: the text is, screenshots aren't. */
export function canRegrade(grade: RevisionGradingResult): boolean {
  return !!grade.submission && grade.submission.imageCount === 0 && !!grade.subject && grade.tasks.length === 1;
}

/** Only a grade of one task has one score to correct. */
export const canCorrect = (grade: RevisionGradingResult) => grade.tasks.length === 1;

/** The reply of a route that returns a grade, or the server's error (else the HTTP status). */
export function readGradeResponse(httpStatus: number, body: any): GradeActionResult {
  if (body?.success === true && body.revision?.id) return { ok: true, grade: body.revision };
  return { ok: false, error: typeof body?.error === 'string' && body.error ? body.error : `HTTP ${httpStatus}` };
}

async function request(url: string, init: RequestInit = {}): Promise<{ status: number; body: any }> {
  const res = await fetch(url, { cache: 'no-store', ...init });
  return { status: res.status, body: await res.json().catch(() => null) };
}

const path = (id: string) => `/api/revisions/${encodeURIComponent(id)}`;
const networkError = (error: any): GradeActionResult => ({ ok: false, error: error?.message || 'Network error' });

/** Saves the student's own score for a grade; `null` goes back to the model's. Never throws. */
export async function saveCorrection(id: string, correction: CorrectionRequest | null): Promise<GradeActionResult> {
  try {
    const { status, body } = await request(`${path(id)}/correction`, {
      method: correction ? 'PUT' : 'DELETE',
      ...(correction
        ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(correction) }
        : undefined),
    });
    return readGradeResponse(status, body);
  } catch (error) {
    return networkError(error);
  }
}

const POLL_MS = 1500;
/** A little over the server's own limit for one grading (3.5 minutes), which ends the job with an error. */
const POLL_LIMIT_MS = 4 * 60_000;

/** Grades a saved answer again and waits for the new grade, which has a new id. Never throws. */
export async function regrade(
  id: string,
  { wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)), now = Date.now } = {}
): Promise<GradeActionResult> {
  try {
    const started = await request(`${path(id)}/regrade`, { method: 'POST' });
    if (!started.body?.jobId) return readGradeResponse(started.status, started.body);
    const until = now() + POLL_LIMIT_MS;
    for (;;) {
      await wait(POLL_MS);
      const { status, body } = await request(`/api/grade-answer/status/${encodeURIComponent(started.body.jobId)}`);
      if (body?.status !== 'processing') return readGradeResponse(status, body);
      if (now() > until) return { ok: false, error: 'Timeout' };
    }
  } catch (error) {
    return networkError(error);
  }
}
