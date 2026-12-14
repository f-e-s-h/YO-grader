import { Router } from 'express';
import type { RevisionByTaskResponse } from '@contract/types';
import type { RevisionStore } from '../storage';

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
