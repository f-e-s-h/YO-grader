/**
 * The look the extension takes from the YO Grader app (`src/appLook.ts`), and telling a dark exam page from a light one
 * (`src/pageTheme.ts`), in Chromium. How open panels follow is in content.test.ts.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');

let browser: any;
let appLook = '';
let pageTheme = '';

async function bundle(entry: string, globalName?: string) {
  const result = await build({
    entryPoints: [path.join(here, '../src', entry)],
    bundle: true,
    format: 'iife',
    globalName,
    write: false,
    target: 'chrome110',
  });
  return result.outputFiles[0].text;
}

before(async () => {
  [appLook, pageTheme] = await Promise.all([bundle('appLook.ts'), bundle('pageTheme.ts', 'YOTheme')]);
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
});

/** A new page with a no-op `__name`: tsx compiles page.evaluate callbacks with esbuild's keepNames. */
async function newPage() {
  const page = await browser.newPage();
  await page.evaluate('globalThis.__name = (fn) => fn;');
  return page;
}

/** A local page with the script and a fake chrome.storage.sync that records every write. */
async function localPage(attribute?: string) {
  const page = await newPage();
  await page.evaluate((value: string | undefined) => {
    const w = window as any;
    w.store = {};
    w.writes = [];
    w.chrome = {
      storage: {
        sync: {
          get: async (defaults: object) => ({ ...defaults, ...w.store }),
          set: async (items: object) => {
            w.writes.push(items);
            Object.assign(w.store, items);
          },
        },
      },
    };
    if (value !== undefined) document.documentElement.setAttribute('data-yo-look', value);
  }, attribute);
  await page.addScriptTag({ content: appLook });
  return page;
}

const setLook = (page: any, look: object) =>
  page.evaluate((v: string) => document.documentElement.setAttribute('data-yo-look', v), JSON.stringify(look));

test("the app's colour and motion are saved to the extension's settings, once per change", async () => {
  const look = { accent: 'blue', hue: 185, dark: 'black', motion: 'subtle' };
  const page = await localPage(JSON.stringify(look));
  await page.waitForFunction(() => (window as any).writes.length === 1);
  assert.deepEqual(await page.evaluate(() => (window as any).writes), [
    { look: { accent: 'blue', hue: 185, dark: 'black' }, motion: 'subtle' },
  ]);

  // Dragging the hue slider: many changes, one write with the last one.
  for (let hue = 10; hue <= 60; hue += 10) await setLook(page, { ...look, accent: 'own', hue });
  await page.waitForFunction(() => (window as any).writes.length === 2);
  assert.equal(await page.evaluate(() => (window as any).writes[1].look.hue), 60);

  // The same look again (e.g. the app reloads) writes nothing.
  await setLook(page, { ...look, accent: 'own', hue: 60 });
  await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => (window as any).writes.length), 2);
  await page.close();
});

test('another local page, or a made-up look, changes nothing', async () => {
  const pages = await Promise.all([localPage(), localPage('{"accent":"pink"}'), localPage('<script>')]);
  await pages[0].waitForTimeout(700);
  for (const page of pages) {
    assert.deepEqual(await page.evaluate(() => (window as any).writes), []);
    await page.close();
  }
});

test('the manifest runs it on local pages only, all of which the extension may already read', () => {
  const manifest = JSON.parse(readFileSync(path.join(here, '../manifest.json'), 'utf8'));
  const script = manifest.content_scripts.find((s: { js: string[] }) => s.js.includes('appLook.js'));
  assert.deepEqual(script.matches, ['http://localhost/*', 'http://127.0.0.1/*']);
  for (const match of script.matches) assert.ok(manifest.host_permissions.includes(match));
});

test('a dark exam page is told from a light one by what it shows, in any colour format', async () => {
  const page = await newPage();
  await page.addScriptTag({ content: pageTheme });
  const dark = (body: string, inner = '') =>
    page.evaluate(
      ([b, i]: string[]) => {
        document.body.style.cssText = b;
        document.body.innerHTML = `<div style="${i}"><p id="x">x</p></div>`;
        return (window as any).YOTheme.isOnDarkPage(document.getElementById('x'));
      },
      [body, inner]
    );
  assert.equal(await dark(''), false, 'no background at all');
  assert.equal(await dark('background:#fff'), false);
  assert.equal(await dark('background:#17181a'), true);
  assert.equal(await dark('background:oklch(0.2 0.02 250)'), true);
  assert.equal(await dark('background:#17181a', 'background:#fafafa'), false, 'the nearest background counts');
  assert.equal(await dark('background:#17181a', 'background:rgb(255 255 255 / 0.05)'), true, 'a faint layer does not');
  assert.equal(await dark('color:#e8e8e8'), true, 'light text on a transparent frame');
  await page.close();
});
