import { Router } from 'express';
import type { ServerEvent } from '@contract/types';
import type { RevisionStore } from '../storage';

/** A comment line this often, so a connection the other end lost is noticed and dropped. */
const HEARTBEAT_MS = 30_000;

/**
 * T21: `GET /api/events`, server-sent events for the app's open pages. `revisions-changed` after every change to the
 * saved grades: a save, correction, deletion, import or sync. It carries no grade data; the app loads the grades again.
 */
export function eventsRouter(store: Pick<RevisionStore, 'onChanged'>): Router {
  const router = Router();
  router.get('/api/events', (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write(': connected\n\n');
    const send = (event: ServerEvent) => res.write(`event: ${event}\ndata: {}\n\n`);
    const stop = store.onChanged(() => send('revisions-changed'));
    const heartbeat = setInterval(() => res.write(': \n\n'), HEARTBEAT_MS);
    heartbeat.unref();
    res.on('close', () => {
      clearInterval(heartbeat);
      stop();
    });
  });
  return router;
}
