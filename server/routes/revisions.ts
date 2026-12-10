import { Router } from 'express';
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
