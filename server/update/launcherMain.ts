/**
 * T11: entry point of `app/launcher.cjs` (bundled by `tools/build-portable.mjs`). The bundle lives in `app/`, so the
 * install root is the folder above it.
 */
import path from 'node:path';
import { runLauncher } from './launcher';

runLauncher({ root: path.resolve(__dirname, '..') }).then(
  (code) => process.exit(code),
  (error) => {
    console.error('[YO Grader] The launcher failed:', error);
    process.exit(1);
  }
);
