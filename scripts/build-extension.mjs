// Builds the Valkolakki browser extension into extension/dist (load it unpacked from there).
import { build } from 'esbuild';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'extension');
const out = path.join(src, 'dist');

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

await build({
  entryPoints: {
    content: path.join(src, 'src/content.ts'),
    background: path.join(src, 'src/background.ts'),
    options: path.join(src, 'src/options.ts'),
  },
  outdir: out,
  bundle: true,
  format: 'iife',
  target: 'chrome110',
  legalComments: 'none',
  logLevel: 'info',
});

for (const file of ['manifest.json', 'options.html']) {
  await copyFile(path.join(src, file), path.join(out, file));
}
console.log(`Extension built: ${path.relative(root, out)} (load it unpacked in chrome://extensions)`);
