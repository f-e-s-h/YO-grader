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
import { ADDRESS_IN_USE_EXIT_CODE, readInstallInfo } from './update/layout';
import { createUpdateService } from './update/service';

// T12: dotenv never replaces a variable that is already set, so a key from the computer's own settings wins over .env.
const keyFromEnvironment = 'DEEPSEEK_API_KEY' in process.env;
dotenv.config();

// YO_GRADER_PORT is for tests (the launcher test); the extension and the README expect 3000.
const PORT = Number(process.env.YO_GRADER_PORT) || DEFAULT_PORT;

async function startServer() {
  ensureDataFile();
  const extensionId = process.env.EXTENSION_ID?.trim() || undefined;
  const store = createRevisionStore(REVISIONS_FILE);
  const sync = createSyncService(store, { appVersion: APP_VERSION });
  // T11: a portable install (app/install.json) updates itself; a git checkout doesn't.
  const install = readInstallInfo(process.cwd(), APP_VERSION);
  const version = install.kind === 'portable' ? install.version : APP_VERSION;
  const testReleases = process.env.YO_UPDATE_TEST_RELEASES?.trim();
  const update = createUpdateService({
    appDir: process.cwd(),
    install,
    currentVersion: version,
    checkEnabled: !/^(off|false|0|no)$/i.test(process.env.UPDATE_CHECK?.trim() ?? ''),
    hasLauncher: typeof process.send === 'function',
    // Test-only: the launcher test serves releases from a local HTTP server.
    ...(testReleases
      ? { releasesBase: testReleases, allowUrl: (url: URL) => url.origin === new URL(testReleases).origin }
      : {}),
  });
  const app = createApp({
    port: PORT,
    extensionId,
    store,
    sync,
    update,
    version,
    apiKeys: { fromEnvironment: keyFromEnvironment },
  });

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

  const server = app.listen(PORT, '127.0.0.1', () => {
    console.log(`YO Grader server running on http://localhost:${PORT}`);
    console.log(describeExtensionAccess(extensionId));
    console.log(describeGradingSetup());
    sync.describe().then(console.log, () => {});
    sync.start();
    update.start();
    // T11: tells the launcher this version started, so it doesn't roll the update back.
    process.send?.({ type: 'ready', version });
  });
  server.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code !== 'EADDRINUSE') throw error;
    // Not a broken update: the launcher doesn't roll back for this exit code.
    console.error(`Port ${PORT}: address already in use. Is YO Grader already open in another window?`);
    process.exit(ADDRESS_IN_USE_EXIT_CODE);
  });

  // Ctrl + C: write a pending sync change first, so the other computer gets the last grade.
  process.on('SIGINT', () => {
    sync.flush().finally(() => process.exit(0));
  });
}

startServer();
