import { Router } from 'express';
import type { ExportFile, ImportResponse } from '@contract/types';
import type { RevisionStore } from '../storage';
import { APP_VERSION } from '../version';
import { parseExportFile } from './parseExportFile';

/** T9: `GET /api/export` (every grade as an `ExportFile` download) and `POST /api/import` (merge by id). */
export function backupRouter(store: RevisionStore): Router {
  const router = Router();

  router.get('/api/export', async (req, res) => {
    try {
      const now = new Date();
      const file: ExportFile = {
        version: 1,
        exportedAt: now.toISOString(),
        appVersion: APP_VERSION,
        revisions: await store.getRevisions(),
      };
      res.attachment(`yo-grader-backup-${now.toISOString().slice(0, 10)}.json`);
      res.type('application/json').send(JSON.stringify(file, null, 2));
    } catch (error: any) {
      console.error('Error exporting revisions:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  router.post('/api/import', async (req, res) => {
    const revisions = parseExportFile(req.body);
    if (typeof revisions === 'string') {
      const body: ImportResponse = { success: false, error: revisions };
      return res.status(400).json(body);
    }
    try {
      const counts = await store.importRevisions(revisions);
      const body: ImportResponse = { success: true, ...counts };
      res.json(body);
    } catch (error: any) {
      console.error('Error importing revisions:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  return router;
}
