import { createHash } from 'node:crypto';
import { Router } from 'express';
import type { RevisionGradingResult } from '@contract/types';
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
}

/**
 * Typed-answer grader: ONE answer typed in a browser exam (the Valkolakki.com extension) graded
 * against that task's HVP text. POST replies 202 with a job id; the extension polls the status route.
 */
export function gradeAnswerRouter({ grade, save }: GradeAnswerDeps): Router {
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

  router.post('/api/grade-answer', (req, res) => {
    const params = parseTypedAnswerBody(req.body);
    if (typeof params === 'string') {
      return res.status(400).json({ success: false, error: params });
    }

    const hash = requestHash(params);
    const sameJob = running.get(hash);
    if (sameJob) return res.status(202).json({ success: true, jobId: sameJob });

    const jobId = 'ans_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
    running.set(hash, jobId);
    jobs.set(jobId, { id: jobId, status: 'processing', createdAt: Date.now() });
    res.status(202).json({ success: true, jobId });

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
