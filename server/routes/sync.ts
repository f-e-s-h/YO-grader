import { Router } from 'express';
import type { SyncResponse, SyncStatus } from '@contract/types';
import { SyncError, type SyncService } from '../sync/service';

/**
 * 0.3.0: sync between computers. `GET /api/sync` (status), `POST /api/sync/enable { folder }`, `POST /api/sync/now`
 * and `POST /api/sync/disable`. Every reply is a `SyncResponse`; a folder problem is a 400 with a plain message.
 */
export function syncRouter(sync: SyncService): Router {
  const router = Router();

  const reply = (step: () => Promise<SyncStatus>) => async (req: any, res: any) => {
    try {
      const body: SyncResponse = { success: true, status: await step() };
      res.json(body);
    } catch (error: any) {
      if (!(error instanceof SyncError)) console.error('Sync error:', error);
      const body: SyncResponse = { success: false, error: error?.message || 'Sync failed.' };
      res.status(error instanceof SyncError ? 400 : 500).json(body);
    }
  };

  router.get(
    '/api/sync',
    reply(() => sync.status())
  );
  router.post('/api/sync/enable', (req, res) => reply(() => sync.enable(req.body?.folder))(req, res));
  router.post(
    '/api/sync/now',
    reply(() => sync.syncNow())
  );
  router.post(
    '/api/sync/disable',
    reply(() => sync.disable())
  );

  return router;
}
