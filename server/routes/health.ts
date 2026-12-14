import { Router } from 'express';
import type { HealthResponse } from '@contract/types';
import { APP_VERSION } from '../version';

/**
 * T10: `GET /api/health` → `HealthResponse`. `providers` says which API keys are set (read at each request, the
 * same test the grading cascade uses), never their values.
 */
export function healthRouter(env: NodeJS.ProcessEnv = process.env): Router {
  const router = Router();
  router.get('/api/health', (req, res) => {
    const body: HealthResponse = {
      status: 'ok',
      version: APP_VERSION,
      providers: { deepseek: Boolean(env.DEEPSEEK_API_KEY), gemini: Boolean(env.GEMINI_API_KEY) },
      timestamp: new Date().toISOString(),
    };
    res.json(body);
  });
  return router;
}
