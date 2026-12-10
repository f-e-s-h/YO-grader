import express from 'express';
import path from 'path';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { createApp, DEFAULT_PORT } from './app';
import { describeGradingSetup } from './gradingService';
import { ensureDataFile } from './storage';

dotenv.config();

const PORT = DEFAULT_PORT;

async function startServer() {
  ensureDataFile();
  const app = createApp({ port: PORT, extensionId: process.env.EXTENSION_ID || undefined });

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
    if (process.env.EXTENSION_ID) console.log(`Accepting the browser extension ${process.env.EXTENSION_ID} only.`);
    console.log(describeGradingSetup());
  });
}

startServer();
