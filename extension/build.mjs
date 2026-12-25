// Builds the Valkolakki browser extension into extension/dist (load it unpacked from there).
import { build } from 'esbuild';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(src, '..');
const out = path.join(src, 'dist');

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

await build({
  entryPoints: {
    content: path.join(src, 'src/content.ts'),
    background: path.join(src, 'src/background.ts'),
    options: path.join(src, 'src/options.ts'),
    appLook: path.join(src, 'src/appLook.ts'),
  },
  outdir: out,
  bundle: true,
  format: 'iife',
  target: 'chrome110',
  legalComments: 'none',
  logLevel: 'info',
});

// Icons are rendered from icons/icon.svg by scripts/render-icons.mjs and committed as PNGs.
const ICON_SIZES = [16, 32, 48, 128];
const files = ['manifest.json', 'options.html', ...ICON_SIZES.map((size) => `icons/icon-${size}.png`)];
await mkdir(path.join(out, 'icons'), { recursive: true });
for (const file of files) {
  await copyFile(path.join(src, file), path.join(out, file));
}
console.log(`Extension built: ${path.relative(root, out)} (load it unpacked in chrome://extensions)`);
