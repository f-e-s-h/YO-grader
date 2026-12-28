import { createHash } from 'node:crypto';
import { Router } from 'express';
import type { RegradeResponse, RevisionGradingResult } from '@contract/types';
import type { GradeTypedAnswerParams } from '../grading/types';
import { formatFriendlyErrorMessage } from '../grading/errors';
import { parseTypedAnswerBody } from './parseTypedAnswerBody';

// In-memory registry of grading jobs; finished jobs expire after 2 hours.
interface TypedAnswerJob {
  id: string;
  status: 'processing' | 'completed' | 'failed';
  createdAt: number;
  revision?: RevisionGradingResult;
  error?: string;
}

const JOB_TTL_MS = 2 * 60 * 60 * 1000;

/** The same for two requests only when everything that is graded, screenshots included, is the same. */
const requestHash = (params: GradeTypedAnswerParams) =>
  createHash('sha256').update(JSON.stringify(params)).digest('hex');

export interface GradeAnswerDeps {
  grade: (params: GradeTypedAnswerParams) => Promise<RevisionGradingResult>;
  /** Saves the grade and returns it as saved (with `attempts` when it replaced an earlier grade). */
  save: (revision: RevisionGradingResult) => Promise<RevisionGradingResult | void>;
  /** T17: the saved grades, to grade one again. */
  getRevisions: () => Promise<RevisionGradingResult[]>;
}

/** T17: math grades from before 0.9.0 didn't save the level, but their exam's address has it. */
function mathLevelOf(revision: RevisionGradingResult): GradeTypedAnswerParams['mathLevel'] {
  const slug = revision.examKey?.match(/matematiikka-(pitka|lyhyt)/)?.[1];
  return revision.submission?.mathLevel ?? (slug as 'pitka' | 'lyhyt' | undefined);
}

/** T17: the request that made a grade, from what was saved with it; or why it can't be graded again. */
export function regradeParams(revision: RevisionGradingResult): GradeTypedAnswerParams | string {
  const { submission, subject, tasks } = revision;
  if (!submission || !subject || tasks.length !== 1) {
    return 'This grade was made before YO Grader saved the answers, so it can only be graded again on Valkolakki.';
  }
  if (submission.imageCount > 0) {
    return "The answer had screenshots, which YO Grader doesn't save, so it can only be graded again on Valkolakki.";
  }
  return {
    subject,
    mathLevel: subject === 'math' ? mathLevelOf(revision) : undefined,
    language: submission.language ?? 'fi',
    source: revision.source === 'valkolakki' ? 'valkolakki' : undefined,
    examKey: revision.examKey,
    examTitle: revision.examTitle,
    questionId: tasks[0].taskId,
    questionText: submission.questionText,
    maxScore: submission.pageMaxScore,
    answerText: submission.answerText,
    answerImages: [],
    hvpText: submission.hvpText,
    hvpVersion: submission.hvpVersion ?? revision.hvpVersion,
  };
}

/**
 * Typed-answer grader: ONE answer typed in a browser exam (the Valkolakki.com extension) graded
 * against that task's HVP text. POST replies 202 with a job id; the extension polls the status route.
 */
export function gradeAnswerRouter({ grade, save, getRevisions }: GradeAnswerDeps): Router {
  const router = Router();
  const jobs = new Map<string, TypedAnswerJob>();
  /**
   * L15: the running job of each request. The same answer sent again meanwhile (two tabs, a second click) waits for that
   * job: a second one would be paid for, and its save would turn the first grade into an "attempt".
   */
  const running = new Map<string, string>();

  setInterval(
    () => {
      const now = Date.now();
      for (const [id, job] of jobs.entries()) {
        if (now - job.createdAt > JOB_TTL_MS) jobs.delete(id);
      }
    },
    10 * 60 * 1000
  ).unref();

  /** Starts grading in the background; returns the id to poll. */
  function startJob(params: GradeTypedAnswerParams): string {
    const hash = requestHash(params);
    const sameJob = running.get(hash);
    if (sameJob) return sameJob;

    const jobId = 'ans_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
    running.set(hash, jobId);
    jobs.set(jobId, { id: jobId, status: 'processing', createdAt: Date.now() });

    (async () => {
      const job = jobs.get(jobId);
      try {
        const graded = await grade(params);
        const revision = (await save(graded)) || graded;
        if (job) {
          job.status = 'completed';
          job.revision = revision;
        }
        console.log(
          `[TypedAnswerJob ${jobId}] ${params.subject} ${params.questionId}: ${revision.totalScore}/${revision.maxScore}`
        );
      } catch (error: any) {
        console.error(`[TypedAnswerJob ${jobId}] Failed:`, error);
        if (job) {
          job.status = 'failed';
          job.error = formatFriendlyErrorMessage(error);
        }
      } finally {
        running.delete(hash);
      }
    })();
    return jobId;
  }

  router.post('/api/grade-answer', (req, res) => {
    const params = parseTypedAnswerBody(req.body);
    if (typeof params === 'string') {
      return res.status(400).json({ success: false, error: params });
    }
    res.status(202).json({ success: true, jobId: startJob(params) });
  });

  // T17: grades a saved answer again. The new grade replaces the old one like any regrade.
  router.post('/api/revisions/:id/regrade', async (req, res) => {
    const reply = (status: number, body: RegradeResponse) => res.status(status).json(body);
    try {
      const revision = (await getRevisions()).find((r) => r.id === req.params.id);
      if (!revision) return reply(404, { success: false, error: 'Revision not found' });
      const params = regradeParams(revision);
      if (typeof params === 'string') return reply(400, { success: false, error: params });
      return reply(202, { success: true, jobId: startJob(params) });
    } catch (error: any) {
      return reply(500, { success: false, error: error.message });
    }
  });

  router.get('/api/grade-answer/status/:jobId', (req, res) => {
    const job = jobs.get(req.params.jobId);
    if (!job) {
      return res.status(404).json({ success: false, error: 'Grading job not found or has expired.' });
    }
    const elapsedSeconds = Math.floor((Date.now() - job.createdAt) / 1000);
    if (job.status === 'completed') {
      return res.json({ success: true, status: 'completed', elapsedSeconds, revision: job.revision });
    }
    if (job.status === 'failed') {
      return res.json({ success: false, status: 'failed', elapsedSeconds, error: job.error || 'Grading failed.' });
    }
    return res.json({ success: true, status: 'processing', elapsedSeconds });
  });

  return router;
}
