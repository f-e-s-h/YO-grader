import { Router } from 'express';
import type { HealthResponse, InstallKind } from '@contract/types';
import { APP_VERSION } from '../version';

export interface HealthInfo {
  /** The running version; `APP_VERSION` by default (a portable install reports its `install.json` version). */
  version?: string;
  installKind?: InstallKind;
  /** T11: the extension version on disk, read at each request (an update can change it). */
  extensionVersion?: () => string | undefined;
}

/**
 * T10: `GET /api/health` → `HealthResponse`. `providers` says which API keys are set (read at each request, the
 * same test the grading cascade uses), never their values. `gemini` is always false since Gemini was removed (T25); the
 * contract keeps it for older apps and extensions. T11 adds `installKind` and `extensionVersion`.
 */
export function healthRouter(env: NodeJS.ProcessEnv = process.env, info: HealthInfo = {}): Router {
  const router = Router();
  router.get('/api/health', (req, res) => {
    const body: HealthResponse = {
      status: 'ok',
      version: info.version ?? APP_VERSION,
      providers: { deepseek: Boolean(env.DEEPSEEK_API_KEY), gemini: false },
      timestamp: new Date().toISOString(),
      installKind: info.installKind,
      extensionVersion: info.extensionVersion?.(),
    };
    res.json(body);
  });
  return router;
}
