import express from 'express';
import type { RevisionGradingResult } from '@contract/types';
import type { GradeTypedAnswerParams } from './grading/types';
import { gradeTypedAnswer } from './gradingService';
import { createRevisionStore, REVISIONS_FILE, type RevisionStore } from './storage';
import { appOriginOnly, hostAllowlist, originCheck } from './security';
import { healthRouter } from './routes/health';
import { gradeAnswerRouter } from './routes/gradeAnswer';
import { revisionsRouter } from './routes/revisions';
import { API_KEY_ROUTES, apiKeysRouter, type ApiKeysOptions } from './routes/apiKeys';
import { backupRouter } from './routes/backup';
import { bugReportRouter } from './routes/bugReport';
import { eventsRouter } from './routes/events';
import { syncRouter } from './routes/sync';
import { taskIndexRouter, type TaskIndexRouterOptions } from './routes/taskIndex';
import { updateRouter } from './routes/update';
import { createSyncService, SYNC_STATE_FILE, type SyncService } from './sync/service';
import { createTaskIndexStore, TASK_INDEX_FILE } from './taskIndex/store';
import { APP_VERSION } from './version';
import { createUpdateService, type UpdateService } from './update/service';
import { RESTART_EXIT_CODE } from './update/layout';

export const DEFAULT_PORT = 3000;

/** JSON only: answers with pasted screenshots can be several MB. */
export const JSON_BODY_LIMIT = '20mb';

/**
 * T9: `POST /api/import` takes a whole backup, which grows with every grade (each keeps its answer, task, HVP and the
 * model's reply) and has no limit on export, so it gets a limit of its own.
 */
export const IMPORT_BODY_LIMIT = '100mb';

const limitText = (limit: string | number) =>
  typeof limit === 'number' ? `${limit} bytes` : limit.replace(/(\d)\s*mb$/i, '$1 MB');

export interface AppOptions {
  port?: number;
  /** Accept only this extension's origin (EXTENSION_ID); YO Grader's pinned ID when unset, any extension for "*". */
  extensionId?: string;
  store?: RevisionStore;
  grade?: (params: GradeTypedAnswerParams) => Promise<RevisionGradingResult>;
  jsonLimit?: string | number;
  /** The body limit of `POST /api/import`; IMPORT_BODY_LIMIT by default. */
  importJsonLimit?: string | number;
  /** Where the health and API key routes look for keys; process.env by default. */
  env?: NodeJS.ProcessEnv;
  /** Where `POST /api/bug-report` appends reports; `data/bug-reports.txt` by default. */
  bugReportsFile?: string;
  /** 0.3.0: sync between computers. index.ts passes the one it starts; otherwise one is made (not started). */
  sync?: SyncService;
  /** Where that made sync service keeps its settings; `data/sync.json` by default. */
  syncStateFile?: string;
  /** T11: the self-update. index.ts passes the one it starts; otherwise a source-install one is made (inactive). */
  update?: UpdateService;
  /** T11: stops the server so the launcher restarts it. Default: flush sync, exit with `RESTART_EXIT_CODE`. */
  restart?: () => void;
  /** T12: which `.env` the Setup page's key goes to. Its key is read from and set in `env`. */
  apiKeys?: ApiKeysOptions;
  /** T28: where the tasks of opened exams are kept (`data/task-index.json` by default), and who labels them. */
  taskIndex?: Partial<Pick<TaskIndexRouterOptions, 'store' | 'label'>>;
  /** The version `GET /api/health` reports; `APP_VERSION` by default. */
  version?: string;
}

/**
 * The store as the routes see it: every local change tells sync, which writes this computer's sync file soon, and a
 * deletion is remembered so the other computers delete the grade too.
 */
export function withSync(store: RevisionStore, sync: SyncService): RevisionStore {
  return {
    ...store,
    async saveRevision(revision) {
      const saved = await store.saveRevision(revision);
      sync.localChanged();
      return saved;
    },
    async deleteRevision(id) {
      const grade = (await store.getRevisions()).find((r) => r.id === id);
      const deleted = await store.deleteRevision(id);
      if (deleted && grade) await sync.recordDeletion(grade);
      return deleted;
    },
    async importRevisions(revisions) {
      await sync.forgetDeletions(revisions.map((r) => r.id));
      const counts = await store.importRevisions(revisions);
      if (counts.added + counts.replaced > 0) sync.localChanged();
      return counts;
    },
    async setCorrection(id, correction) {
      const saved = await store.setCorrection(id, correction);
      if (saved) sync.localChanged();
      return saved;
    },
  };
}

/**
 * The API: security checks, routes and JSON errors. index.ts adds the app's pages (Vite in dev,
 * dist/ in production) after it and starts listening.
 */
export function createApp(options: AppOptions = {}): express.Express {
  const port = options.port ?? DEFAULT_PORT;
  const baseStore = options.store ?? createRevisionStore(REVISIONS_FILE);
  const sync =
    options.sync ??
    createSyncService(baseStore, { stateFile: options.syncStateFile ?? SYNC_STATE_FILE, appVersion: APP_VERSION });
  const store = withSync(baseStore, sync);
  const update =
    options.update ??
    createUpdateService({
      appDir: process.cwd(),
      install: { kind: 'source', version: APP_VERSION },
      currentVersion: APP_VERSION,
    });
  const restart = options.restart ?? (() => void sync.flush().finally(() => process.exit(RESTART_EXIT_CODE)));
  const app = express();

  // T11: an update restarts the server, so it waits while an answer is being graded.
  let runningGrades = 0;
  const baseGrade = options.grade ?? ((params: GradeTypedAnswerParams) => gradeTypedAnswer(params));
  const grade = async (params: GradeTypedAnswerParams) => {
    runningGrades++;
    try {
      return await baseGrade(params);
    } finally {
      runningGrades--;
    }
  };

  app.use(hostAllowlist(port));
  app.use('/api', originCheck(port, options.extensionId));
  app.use(API_KEY_ROUTES, appOriginOnly(port));
  const importLimit = options.importJsonLimit ?? IMPORT_BODY_LIMIT;
  // The import's own parser runs first; the general one then sees the body as parsed and skips it.
  app.use('/api/import', express.json({ limit: importLimit }));
  app.use(express.json({ limit: options.jsonLimit ?? JSON_BODY_LIMIT }));

  app.use(
    healthRouter(options.env, {
      version: options.version ?? APP_VERSION,
      installKind: update.installKind,
      extensionVersion: () => update.extensionVersion(),
    })
  );
  app.use(apiKeysRouter(options.env, options.apiKeys));
  app.use(gradeAnswerRouter({ grade, save: store.saveRevision, getRevisions: store.getRevisions }));
  app.use(revisionsRouter(store));
  app.use(eventsRouter(store));
  app.use(
    taskIndexRouter({
      store: options.taskIndex?.store ?? createTaskIndexStore(TASK_INDEX_FILE),
      label: options.taskIndex?.label,
      env: options.env,
    })
  );
  app.use(backupRouter(store));
  app.use(bugReportRouter(store, options.bugReportsFile));
  app.use(syncRouter(sync));
  app.use(updateRouter({ update, hasRunningJobs: () => runningGrades > 0, restart }));

  // API errors (e.g. malformed JSON) always come back as JSON, never as HTML.
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    // T12: a parse error quotes the body, which can hold a key: neither the log nor the reply may show it.
    if (/^\/api\/settings\//i.test(req.path)) {
      return res.status(err?.status || 500).json({ success: false, error: 'The request could not be read.' });
    }
    if (!req.path.startsWith('/api')) return next(err);
    if (err?.type === 'entity.too.large' && req.path === '/api/import') {
      return res.status(413).json({
        success: false,
        error: `The backup file is too large to import (over ${limitText(importLimit)}).`,
      });
    }
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({
        success: false,
        error:
          `The answer's images are too large to send (over ${JSON_BODY_LIMIT.replace('mb', ' MB')} together). ` +
          'Use fewer or smaller screenshots, then grade again.',
      });
    }
    console.error('API Error:', err);
    res.status(err.status || 500).json({
      success: false,
      error: err.message || 'An unexpected error occurred while processing the request.',
    });
  });

  // Unknown /api/* routes get a JSON 404 instead of falling through to the SPA's index.html.
  app.all('/api/*', (req, res) => {
    res.status(404).json({
      success: false,
      error: `API endpoint not found: ${req.method} ${req.path}`,
    });
  });

  return app;
}
