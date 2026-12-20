import { Router, type Request, type Response } from 'express';
import type { UpdateResponse, UpdateStatus } from '@contract/types';
import { UpdateError, type UpdateService } from '../update/service';

export interface UpdateRouteDeps {
  update: UpdateService;
  /** True while a grading job runs: restarting then would lose it. */
  hasRunningJobs: () => boolean;
  /** Saves what needs saving and stops the server with `RESTART_EXIT_CODE`; the launcher starts it again. */
  restart: () => void;
  /** How long to wait after replying before restarting, so the reply reaches the app. */
  restartDelayMs?: number;
}

/**
 * T11: the self-update. `GET /api/update` (status), `POST /api/update/check`, `POST /api/update/install` (installs
 * the staged update by restarting), `POST /api/update/rollback` (goes back by restarting), `POST
 * /api/update/acknowledge` (the app has shown "Updated" / "Went back") and `PUT /api/update/settings
 * { autoInstallFixes }`. Every reply is an `UpdateResponse`; a request that doesn't apply is a 400 with a plain
 * message, and install or rollback during grading is a 409.
 */
export function updateRouter({ update, hasRunningJobs, restart, restartDelayMs = 300 }: UpdateRouteDeps): Router {
  const router = Router();

  const fail = (res: Response, error: any) => {
    if (!(error instanceof UpdateError)) console.error('Update error:', error);
    const body: UpdateResponse = { success: false, error: error?.message || 'The update failed.' };
    res.status(error instanceof UpdateError ? 400 : 500).json(body);
  };

  const reply =
    (step: (req: Request) => UpdateStatus | Promise<UpdateStatus>) => async (req: Request, res: Response) => {
      try {
        const body: UpdateResponse = { success: true, status: await step(req) };
        res.json(body);
      } catch (error) {
        fail(res, error);
      }
    };

  /** Install and rollback: refuse during grading, prepare, reply, then restart. */
  const restartWith = (prepare: () => UpdateStatus | Promise<UpdateStatus>) => async (req: Request, res: Response) => {
    if (hasRunningJobs()) {
      const body: UpdateResponse = {
        success: false,
        error: 'Wait until the grading in progress finishes, then try again.',
      };
      return res.status(409).json(body);
    }
    try {
      const status = await prepare();
      const body: UpdateResponse = { success: true, status, restarting: true };
      res.json(body);
      setTimeout(restart, restartDelayMs);
    } catch (error) {
      fail(res, error);
    }
  };

  router.get(
    '/api/update',
    reply(() => update.status())
  );
  router.post(
    '/api/update/check',
    reply(() => update.check())
  );
  router.post('/api/update/install', restartWith(update.prepareInstall));
  router.post('/api/update/rollback', restartWith(update.prepareRollback));
  router.post(
    '/api/update/acknowledge',
    reply(() => update.acknowledge())
  );
  router.put(
    '/api/update/settings',
    reply((req) => update.setSettings(req.body))
  );

  return router;
}
