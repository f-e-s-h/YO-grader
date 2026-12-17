import express from 'express';
import path from 'path';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { createApp, DEFAULT_PORT } from './app';
import { describeGradingSetup } from './gradingService';
import { createRevisionStore, ensureDataFile, REVISIONS_FILE } from './storage';
import { createSyncService } from './sync/service';
import { APP_VERSION } from './version';
import { describeExtensionAccess } from './security';

dotenv.config();

const PORT = DEFAULT_PORT;

async function startServer() {
  ensureDataFile();
  const extensionId = process.env.EXTENSION_ID?.trim() || undefined;
  const store = createRevisionStore(REVISIONS_FILE);
  const sync = createSyncService(store, { appVersion: APP_VERSION });
  const app = createApp({ port: PORT, extensionId, store, sync });

  if (process.env.NODE_ENV !== 'production') {
    // vite.config.ts at the repo root serves the React app from app/.
    const vite = await createViteServer({
      configFile: path.join(process.cwd(), 'vite.config.ts'),
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '127.0.0.1', () => {
    console.log(`YO Grader server running on http://localhost:${PORT}`);
    console.log(describeExtensionAccess(extensionId));
    console.log(describeGradingSetup());
    sync.describe().then(console.log, () => {});
    sync.start();
  });

  // Ctrl + C: write a pending sync change first, so the other computer gets the last grade.
  process.on('SIGINT', () => {
    sync.flush().finally(() => process.exit(0));
  });
}

startServer();
