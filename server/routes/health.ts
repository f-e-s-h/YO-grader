import { Router } from 'express';

export function healthRouter(): Router {
  const router = Router();
  router.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });
  return router;
}
