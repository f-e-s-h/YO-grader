import { Router, type Response } from 'express';
import type {
  CorrectionResponse,
  GradeCorrection,
  RevisionByTaskResponse,
  RevisionGradingResult,
} from '@contract/types';
import type { RevisionStore } from '../storage';

/** The student's note on a correction is a sentence or two. */
const MAX_NOTE_LENGTH = 1000;

export function revisionsRouter(store: RevisionStore): Router {
  const router = Router();

  // All saved grades, newest first. An unreadable grades file is a 500 whose message says so.
  router.get('/api/revisions', async (req, res) => {
    try {
      const revisions = await store.getRevisions();
      res.json({ success: true, revisions });
    } catch (error: any) {
      console.error('Error reading revisions:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // T5: the newest grade whose examKey and first task id match, for the extension after a browser restart.
  router.get('/api/revisions/by-task', async (req, res) => {
    const examKey = typeof req.query.examKey === 'string' ? req.query.examKey.trim() : '';
    const questionId = typeof req.query.questionId === 'string' ? req.query.questionId.trim() : '';
    if (!examKey || !questionId) {
      const body: RevisionByTaskResponse = { success: false, error: 'examKey and questionId are required.' };
      return res.status(400).json(body);
    }
    try {
      // getRevisions is newest first, so the first match is the newest.
      const revision = (await store.getRevisions()).find(
        (r) => r.examKey === examKey && r.tasks?.[0]?.taskId === questionId
      );
      const body: RevisionByTaskResponse = revision
        ? { success: true, revision }
        : { success: false, error: 'No saved grade for this task.' };
      res.status(revision ? 200 : 404).json(body);
    } catch (error: any) {
      console.error('Error reading revisions:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // T13: the student's own correction of a wrong grade. The model's score stays as it was.
  async function sendCorrection(id: string, correction: GradeCorrection | undefined, res: Response) {
    const reply = (status: number, body: CorrectionResponse) => res.status(status).json(body);
    try {
      const revision = await store.setCorrection(id, correction);
      if (!revision) return reply(404, { success: false, error: 'Revision not found' });
      return reply(200, { success: true, revision });
    } catch (error: any) {
      console.error('Error saving a correction:', error);
      return reply(500, { success: false, error: error.message });
    }
  }

  router.put('/api/revisions/:id/correction', async (req, res) => {
    const badRequest = (error: string) => res.status(400).json({ success: false, error } satisfies CorrectionResponse);
    const { totalScore, note } = req.body ?? {};
    if (note !== undefined && typeof note !== 'string') return badRequest('note must be text.');
    let grade: RevisionGradingResult | undefined;
    try {
      grade = (await store.getRevisions()).find((r) => r.id === req.params.id);
    } catch (error: any) {
      return res.status(500).json({ success: false, error: error.message });
    }
    if (!grade) return res.status(404).json({ success: false, error: 'Revision not found' });
    if (grade.tasks.length !== 1) return badRequest('Only a grade of one task can be corrected.');
    if (typeof totalScore !== 'number' || !(totalScore >= 0 && totalScore <= grade.maxScore)) {
      return badRequest(`totalScore must be a number from 0 to ${grade.maxScore}.`);
    }
    const text = note?.trim().slice(0, MAX_NOTE_LENGTH);
    const correction = { totalScore, ...(text ? { note: text } : {}), correctedAt: new Date().toISOString() };
    return sendCorrection(grade.id, correction, res);
  });

  router.delete('/api/revisions/:id/correction', (req, res) => sendCorrection(req.params.id, undefined, res));

  router.delete('/api/revisions/:id', async (req, res) => {
    try {
      const deleted = await store.deleteRevision(req.params.id);
      if (!deleted) {
        return res.status(404).json({ success: false, error: 'Revision not found' });
      }
      res.json({ success: true, message: 'Revision deleted successfully' });
    } catch (error: any) {
      console.error('Error deleting revision:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  return router;
}
