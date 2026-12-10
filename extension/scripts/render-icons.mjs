// Renders extension/icons/icon.svg to the PNG icons the manifest uses (16, 32, 48 and 128 px).
// Run it after changing the SVG: node extension/scripts/render-icons.mjs (needs Playwright's Chromium).
// The PNGs are committed, so a normal build doesn't need this.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'icons');
const svg = await readFile(path.join(dir, 'icon.svg'), 'utf8');
const SIZES = [16, 32, 48, 128];

const browser = await chromium.launch();
try {
  for (const size of SIZES) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    const scaled = svg.replace(/width="128" height="128"/, `width="${size}" height="${size}"`);
    await page.setContent(`<html><body style="margin:0;background:transparent">${scaled}</body></html>`);
    await page.screenshot({ path: path.join(dir, `icon-${size}.png`), omitBackground: true });
    await page.close();
    console.log(`icons/icon-${size}.png`);
  }
} finally {
  await browser.close();
}
