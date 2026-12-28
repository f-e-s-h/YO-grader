/**
 * Runs the real content script (extension/src/content.ts) in Chromium on a saved Valkolakki fixture,
 * with a fake `chrome` object standing in for the extension APIs and the YO Grader server.
 * Covers E1 (live language switch), E2 (Cancel), E3 (screenshot shrinking), X1 (collapsible sections),
 * the Options page labels (X3) and health check (T10), restoring a grade from the server (T5), rich text (T6),
 * the "Open in YO Grader" link (T8), the model footer (T3), skipped screenshots (E4), the start hint (X4) and the
 * DeepSeek-only Options page (T25).
 *
 * Needs Playwright's Chromium, like extract.test.ts.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { SELECTORS } from '../src/extract';
import { ALLOWED_API_PATH } from '../src/messages';
import { VALKOLAKKI_THEMES } from './fixtures/themes';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const SCREENSHOT_DIR = process.env.YO_SCREENSHOT_DIR; // set to save a screenshot of the panel

let browser: any;
let contentBundle = '';
let optionsBundle = '';
let imagesBundle = '';
let extractBundle = '';
/** A noisy 2400 × 1800 PNG, several MB: has to be both downscaled and recompressed. */
let bigPng: Buffer;
/** A 1 × 1 PNG: sent as it is, so a test with many screenshots stays quick. */
const smallPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

/**
 * A new page. tsx compiles this file with esbuild's keepNames, which wraps named functions inside
 * page.evaluate callbacks in a `__name(...)` helper that only exists in Node; give the page a no-op one.
 */
async function newPage(options?: object) {
  const page = await browser.newPage(options);
  const shim = 'globalThis.__name = (fn) => fn;';
  await page.addInitScript(shim); // for documents loaded later
  await page.evaluate(shim); // for the current about:blank
  return page;
}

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
  [contentBundle, optionsBundle, imagesBundle, extractBundle] = await Promise.all([
    bundle('content.ts'),
    bundle('options.ts'),
    bundle('images.ts', 'YOImages'),
    bundle('extract.ts', 'YOExtract'),
  ]);
  browser = await chromium.launch();
  const page = await newPage();
  const base64: string = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(2400, 1800);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 2400, 1800);
    // Handwriting-like strokes over light noise: compressible, but far over the limits as PNG.
    let seed = 1;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let y = 0; y < 1800; y += 3)
      for (let x = 0; x < 2400; x += 3) {
        const v = 200 + Math.floor(rand() * 55);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 3, 3);
      }
    ctx.strokeStyle = '#1e3a8a';
    ctx.lineWidth = 4;
    for (let i = 0; i < 400; i++) {
      ctx.beginPath();
      ctx.moveTo(rand() * 2400, rand() * 1800);
      ctx.bezierCurveTo(rand() * 2400, rand() * 1800, rand() * 2400, rand() * 1800, rand() * 2400, rand() * 1800);
      ctx.stroke();
    }
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  });
  bigPng = Buffer.from(base64, 'base64');
  await page.close();
});

after(async () => {
  await browser?.close();
});

/**
 * In-page fake of the chrome.* APIs: chrome.storage (with onChanged) and runtime.sendMessage, which
 * plays the background worker and the YO Grader server. window.__yo records what the page sent.
 * `byTask` is the grade `GET /api/revisions/by-task` answers with (404 when absent); the fake checks the
 * path against the real ALLOWED_API_PATH source, like the background worker does.
 */
function fakeChrome({
  byTask,
  allowed,
  manifestVersion = '0.4.0',
  local = {},
  ...initial
}: {
  language: 'fi' | 'en';
  byTask?: unknown;
  allowed?: string;
  manifestVersion?: string;
  /** What chrome.storage.local holds, e.g. `installKind` (X4). */
  local?: Record<string, unknown>;
}) {
  const w = window as any;
  const store: Record<string, unknown> = { serverUrl: 'http://localhost:3000', ...initial };
  const listeners: ((changes: any, area: string) => void)[] = [];
  const session: Record<string, unknown> = {};
  const allowedPath = allowed ? new RegExp(allowed) : null;
  w.__yo = {
    posts: [] as any[],
    polls: 0,
    job: { status: 'processing', elapsedSeconds: 3 } as any,
    byTaskPaths: [] as string[],
    reports: [] as any[],
    taskIndex: [] as any[],
    session,
    local,
    down: false, // true: the YO Grader server isn't running
  };
  w.chrome = {
    storage: {
      sync: {
        async get(defaults: Record<string, unknown>) {
          return { ...defaults, ...store };
        },
        async set(items: Record<string, unknown>) {
          const changes: Record<string, unknown> = {};
          for (const [key, newValue] of Object.entries(items)) {
            changes[key] = { oldValue: store[key], newValue };
            store[key] = newValue;
          }
          for (const listener of listeners) listener(changes, 'sync');
        },
      },
      session: { async get() {}, async set() {} },
      local: {
        async get(key: string) {
          return key in local ? { [key]: local[key] } : {};
        },
        async set(items: Record<string, unknown>) {
          Object.assign(local, items);
        },
      },
      onChanged: {
        addListener: (l: any) => listeners.push(l),
        removeListener: () => {},
      },
    },
    runtime: {
      getManifest: () => ({ version: manifestVersion }),
      async sendMessage(message: any) {
        // T11: after the extension reloads (an update), the page's old content script is cut off.
        if (w.__yo.invalidated) throw new Error('Extension context invalidated.');
        if (message.type === 'cache-get') return session[message.key] ?? null;
        if (message.type === 'cache-set') return ((session[message.key] = message.value), true);
        const { method, path, body } = message.request;
        if (w.__yo.down)
          return { ok: false, status: 0, json: {}, networkError: true, serverUrl: 'http://localhost:3000' };
        if (allowedPath && !allowedPath.test(path)) return { ok: false, status: 400, json: {}, serverUrl: '' };
        if (method === 'GET' && path.startsWith('/api/revisions/by-task?')) {
          w.__yo.byTaskPaths.push(path);
          return byTask
            ? { ok: true, status: 200, json: { success: true, revision: byTask }, serverUrl: 'http://localhost:3000' }
            : { ok: false, status: 404, json: { success: false, error: 'No saved grade for this task.' } };
        }
        if (method === 'POST' && path === '/api/grade-answer') {
          w.__yo.posts.push(body);
          return { ok: true, status: 202, json: { jobId: 'job-1' }, serverUrl: 'http://localhost:3000' };
        }
        if (method === 'POST' && path === '/api/task-index') {
          w.__yo.taskIndex.push(body);
          return { ok: true, status: 202, json: { success: true, state: 'labelling' }, serverUrl: '' };
        }
        if (method === 'POST' && path === '/api/bug-report') {
          w.__yo.reports.push(body);
          return {
            ok: true,
            status: 200,
            json: { success: true, reportText: `# YO Grader debug info\n${body.note}`, file: 'data/bug-reports.txt' },
            serverUrl: 'http://localhost:3000',
          };
        }
        if (path === '/api/grade-answer/status/job-1') {
          w.__yo.polls++;
          return { ok: true, status: 200, json: w.__yo.job, serverUrl: 'http://localhost:3000' };
        }
        return { ok: false, status: 404, json: {}, serverUrl: 'http://localhost:3000' };
      },
    },
  };
}

const REVISION = {
  id: 'r1',
  taskLabel: 'Task 2.1',
  totalScore: 7,
  maxScore: 10,
  confidence: 'High',
  confidenceNotes: 'Selkeä vastaus.',
  tasks: [
    {
      taskId: '2.1',
      score: 7,
      maxScore: 10,
      status: 'partial',
      whatIsCorrect: 'Reaktioyhtälö $2KClO_3 \\to 2KCl + 3O_2$ on oikein.',
      pointsLostExplanation: 'Lämpö jäi perustelematta.',
      correctApproach: 'Kirjoita tasapainotettu reaktioyhtälö ja perustele.',
      criteriaChecklist: [
        { criterion: 'Reaktioyhtälö', pointsAllocated: 3, pointsEarned: 3, status: 'passed', feedback: 'Oikein.' },
        { criterion: 'Olomuodot', pointsAllocated: 2, pointsEarned: 1, status: 'partial', feedback: 'Puuttuu (g).' },
        { criterion: 'Lämmön perustelu', pointsAllocated: 5, pointsEarned: 3, status: 'partial' },
      ],
    },
  ],
};

/** What extract.ts reads from the chemistry fixture's open task: the input a restored grade is compared with. */
interface PageTask {
  answerText: string;
  imageSrcs: string[];
  hvpVersion?: string;
}

/**
 * Opens the chemistry fixture with the content script. `byTask` builds the grade the fake server has saved for
 * the task (from the task as extract.ts reads it), for T5. `editHtml` changes the fixture before it is served.
 */
async function openChemistry(
  language: 'fi' | 'en' = 'fi',
  byTask?: (task: PageTask) => unknown,
  editHtml: (html: string) => string = (html) => html
) {
  const html = editHtml(readFileSync(path.join(here, 'fixtures', 'chemistry.html'), 'utf8'));
  const shareMatch = html.match(/<!-- captured from (\S+) -->/);
  const page = await newPage({ viewport: { width: 900, height: 900 } });
  await page.route('https://valkolakki.com/**', (route: any) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/ktp/authorized/screenshot/missing')) return route.fulfill({ status: 404, body: '' });
    if (url.pathname.startsWith('/ktp/authorized/screenshot/small'))
      return route.fulfill({ contentType: 'image/png', body: smallPng });
    if (url.pathname.startsWith('/ktp/authorized/screenshot/'))
      return route.fulfill({ contentType: 'image/png', body: bigPng });
    if (url.pathname.startsWith('/math.svg')) return route.fulfill({ contentType: 'image/svg+xml', body: '<svg/>' });
    return route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html><head><meta charset="utf-8"></head><body>${html}</body></html>`,
    });
  });
  await page.goto(`https://valkolakki.com${shareMatch ? shareMatch[1] : '/exam'}`);
  let saved: unknown;
  if (byTask) {
    await page.addScriptTag({ content: extractBundle });
    const task: PageTask = await page.evaluate(() => {
      const X = (window as any).YOExtract;
      return X.extractTask(
        document.querySelector(`${X.SELECTORS.gradingInstruction}.${X.SELECTORS.gradingInstructionOpen}`)
      );
    });
    saved = byTask(task);
  }
  await page.evaluate(fakeChrome, { language, byTask: saved, allowed: ALLOWED_API_PATH.source });
  await page.addScriptTag({ content: contentBundle });
  const panel = page.locator('[data-yo-grader]');
  await panel.locator('button.grade').waitFor();
  return { page, panel };
}

const setLanguage = (page: any, language: 'fi' | 'en') =>
  page.evaluate((language: string) => (window as any).chrome.storage.sync.set({ language }), language);

test('E1: the panel switches language live when Options saves a new one', async () => {
  const { page, panel } = await openChemistry('fi');
  const button = panel.locator('button.grade');
  assert.equal(await button.textContent(), 'Arvioi YO Graderilla');
  await setLanguage(page, 'en');
  assert.equal(await button.textContent(), 'Grade with YO Grader');
  await setLanguage(page, 'fi');
  assert.equal(await button.textContent(), 'Arvioi YO Graderilla');
  await page.close();
});

test('E2 + E3: Cancel stops polling with a note; the screenshot was shrunk before sending', async () => {
  const { page, panel } = await openChemistry('fi');
  const button = panel.locator('button.grade');
  const cancel = panel.locator('button.cancel');
  assert.equal(await cancel.isVisible(), false, 'no Cancel while idle');

  await button.click();
  await cancel.waitFor({ state: 'visible' });
  assert.equal(await cancel.textContent(), 'Peruuta');
  assert.equal(await button.isDisabled(), true);
  // Wait for the answer to be sent (the screenshot is shrunk first) and polled once.
  await page.waitForFunction(() => (window as any).__yo.polls >= 1, null, { timeout: 15000 });

  // The request body keeps the frozen contract's shape.
  const body = await page.evaluate(() => (window as any).__yo.posts[0]);
  assert.deepEqual(Object.keys(body).sort(), [
    'answerImages',
    'answerText',
    'examKey',
    'examTitle',
    'hvpText',
    'hvpVersion',
    'language',
    'mathLevel',
    'maxScore',
    'questionId',
    'questionText',
    'source',
    'subject',
  ]);
  assert.equal(body.language, 'fi');
  assert.equal(body.answerImages.length, 1);
  const image = body.answerImages[0];
  assert.equal(image.mimeType, 'image/webp');
  const bytes = Buffer.from(image.dataBase64, 'base64');
  assert.ok(bigPng.length > 2 * 1024 * 1024, `the source PNG is big (${bigPng.length} bytes)`);
  assert.ok(bytes.length <= 1.5 * 1024 * 1024, `sent image is ${bytes.length} bytes`);
  const size = await page.evaluate(async (b64: string) => {
    const blob = await (await fetch(`data:image/webp;base64,${b64}`)).blob();
    const bitmap = await createImageBitmap(blob);
    return { width: bitmap.width, height: bitmap.height };
  }, image.dataBase64);
  assert.deepEqual(size, { width: 1600, height: 1200 });

  await cancel.click();
  const status = panel.locator('.status');
  assert.match(await status.textContent(), /Arviointi peruttu\. Palvelin voi silti/);
  assert.equal(await cancel.isVisible(), false);
  assert.equal(await button.isDisabled(), false);
  // The note follows a language switch too.
  await setLanguage(page, 'en');
  assert.match(await status.textContent(), /Grading cancelled\. The server may still finish/);

  // No more polls after Cancel, and a late result doesn't replace the note.
  const pollsAtCancel = await page.evaluate(() => (window as any).__yo.polls);
  await page.evaluate((revision: unknown) => ((window as any).__yo.job = { status: 'completed', revision }), REVISION);
  await page.waitForTimeout(3000);
  assert.equal(await page.evaluate(() => (window as any).__yo.polls), pollsAtCancel);
  assert.equal(await panel.locator('.score').count(), 0);
  await page.close();
});

test('X1 + E1: result sections collapse, criteria open; a language switch keeps what the student opened', async () => {
  const { page, panel } = await openChemistry('fi');
  await page.evaluate((revision: unknown) => ((window as any).__yo.job = { status: 'completed', revision }), REVISION);
  await panel.locator('button.grade').click();
  await panel.locator('.score').waitFor({ timeout: 15000 });

  const sections = () =>
    panel
      .locator('details')
      .evaluateAll((all: HTMLDetailsElement[]) =>
        all.map((d) => ({ key: d.dataset.section, open: d.open, title: d.querySelector('summary')!.textContent }))
      );
  assert.deepEqual(await sections(), [
    { key: 'criteria', open: true, title: 'Pisteytys HVP:n mukaan' },
    { key: 'correct', open: false, title: 'Oikein' },
    { key: 'lost', open: false, title: 'Pistemenetykset' },
    { key: 'approach', open: false, title: 'Mallivastauksen idea' },
    { key: 'notes', open: false, title: 'Huomiot' },
  ]);
  assert.equal(await panel.locator('ul.criteria li').count(), 3);
  assert.equal(await panel.locator('details[data-section="correct"] .body').isVisible(), false);

  // Keyboard: focus the "Oikein" summary and open it with Enter; close the criteria with Space.
  await panel.locator('details[data-section="correct"] summary').focus();
  await page.keyboard.press('Enter');
  await panel.locator('details[data-section="criteria"] summary').focus();
  await page.keyboard.press('Space');
  assert.equal(await panel.locator('details[data-section="correct"] .body').isVisible(), true);
  assert.equal(await panel.locator('ul.criteria').isVisible(), false);

  if (SCREENSHOT_DIR) {
    await page.keyboard.press('Space'); // criteria open again for the screenshot
    await panel.scrollIntoViewIfNeeded();
    await page.setViewportSize({ width: 900, height: 1200 });
    const shot = await panel.screenshot({ path: path.join(SCREENSHOT_DIR, 'panel-fi.png') });
    assert.ok(shot.length > 0);
    await page.keyboard.press('Space');
  }

  await setLanguage(page, 'en');
  assert.deepEqual(await sections(), [
    { key: 'criteria', open: false, title: 'Scoring by the HVP' },
    { key: 'correct', open: true, title: 'Correct' },
    { key: 'lost', open: false, title: 'Points lost' },
    { key: 'approach', open: false, title: 'Model approach' },
    { key: 'notes', open: false, title: 'Notes' },
  ]);
  assert.equal(await panel.locator('button.grade').textContent(), 'Grade again');
  assert.match(await panel.locator('.score small').textContent(), /high confidence/);
  if (SCREENSHOT_DIR) {
    await panel.locator('details[data-section="criteria"] summary').click();
    await panel.screenshot({ path: path.join(SCREENSHOT_DIR, 'panel-en.png') });
  }
  await page.close();
});

test('point blocks: a waiting wave while grading, a new grade lands block by block; motion can be off', async () => {
  const { page, panel } = await openChemistry('fi');
  await panel.locator('button.grade').click();
  // While grading: empty blocks breathing in a wave next to the stage, hidden from screen readers.
  await panel.locator('.status .pb.wait').first().waitFor({ timeout: 15000 });
  assert.equal(await panel.locator('.status .pb-row').getAttribute('aria-hidden'), 'true');
  await page.waitForFunction(() => (window as any).__yo.polls >= 1, null, { timeout: 15000 });
  assert.match(await panel.locator('.status').textContent(), /\(3 s\)$/);

  await page.evaluate((revision: unknown) => ((window as any).__yo.job = { status: 'completed', revision }), REVISION);
  await panel.locator('.score').waitFor({ timeout: 15000 });
  assert.equal(await panel.locator('.status .pb').count(), 0, 'the wave is gone');
  // 7 / 10 as blocks grouped by criterion (3 + 2 + 5); the seven filled ones land, then the score pops.
  const groups = await panel
    .locator('.hero .blocks .pb-group')
    .evaluateAll((all: Element[]) =>
      all.map((g) => [...g.children].map((b) => (b.classList.contains('full') ? 1 : 0)))
    );
  assert.deepEqual(groups, [
    [1, 1, 1],
    [1, 0],
    [1, 1, 1, 0, 0],
  ]);
  assert.equal(await panel.locator('.hero .blocks').getAttribute('aria-hidden'), 'true');
  assert.equal(await panel.locator('.hero .pb.land-signature').count(), 7);
  assert.equal(await panel.locator('.score.score-pop').count(), 1);
  assert.equal(await panel.locator('ul.criteria li .pts .pb').count(), 10, 'each criterion has its own blocks');

  // A language switch re-renders the grade without landing it again.
  await setLanguage(page, 'en');
  assert.equal(await panel.locator('.hero .pb.land-signature').count(), 0);
  assert.equal(await panel.locator('.score.score-pop').count(), 0);

  // The motion setting from the app reaches the open panel.
  assert.equal(await panel.locator('.card').getAttribute('data-motion'), 'full');
  await page.evaluate(() => (window as any).chrome.storage.sync.set({ motion: 'off' }));
  assert.equal(await panel.locator('.card').getAttribute('data-motion'), 'off');
  await page.close();
});

test("X6: the panel follows Valkolakki's theme, also when it is switched while the panel is open", async () => {
  const { page, panel } = await openChemistry('fi');
  // As Valkolakki does it: one <style> whose text is replaced. No class or attribute on <html> or <body> changes.
  const switchTo = (name: string) =>
    page.evaluate((theme: Record<string, string>) => {
      const style = document.getElementById('theme') ?? document.head.appendChild(document.createElement('style'));
      style.id = 'theme';
      const vars = Object.entries(theme).map(([key, value]) => `--color-${key}: ${value};`);
      style.textContent = `:root { ${vars.join(' ')} } body { background: var(--color-surface); }`;
    }, VALKOLAKKI_THEMES[name]);
  const colours = () =>
    panel.locator('.card').evaluate((card: HTMLElement) => {
      const button = getComputedStyle(card.querySelector('button.grade')!);
      return [getComputedStyle(card).backgroundColor, button.backgroundColor, button.color];
    });
  for (const [name, card, button, text] of [
    ['Erikoisteema / 3am', 'rgb(0, 0, 0)', 'rgb(108, 159, 212)', 'rgb(0, 0, 0)'],
    ['Kuusenvihreä / Tumma', 'rgb(12, 43, 31)', 'rgb(168, 211, 187)', 'rgb(12, 43, 31)'],
    ['YTL Valkoinen / Sininen', 'rgb(255, 255, 255)', 'rgb(32, 77, 153)', 'rgb(255, 255, 255)'],
  ]) {
    await switchTo(name);
    await page.waitForTimeout(400);
    assert.deepEqual(await colours(), [card, button, text], name);
  }
  // The colour picked in YO Grader doesn't matter while Valkolakki has a theme.
  await page.evaluate(() =>
    (window as any).chrome.storage.sync.set({ look: { accent: 'own', hue: 300, dark: 'black' } })
  );
  assert.equal((await colours())[1], 'rgb(32, 77, 153)');
  await page.close();
});

test("X6: on a page without a theme the panel has the app's colour, and is light or dark like the page", async () => {
  const { page, panel } = await openChemistry('fi');
  const colours = () =>
    panel.locator('.card').evaluate((card: HTMLElement) => ({
      card: getComputedStyle(card).backgroundColor,
      button: getComputedStyle(card.querySelector('button.grade')!).backgroundColor,
    }));
  const orange = { card: 'rgb(255, 255, 255)', button: 'rgb(184, 80, 15)' };
  assert.deepEqual(await colours(), orange);

  // A new look from the app reaches the open panel; a light page keeps it light.
  const look = { accent: 'blue', hue: 185, dark: 'black' };
  await page.evaluate((l: object) => (window as any).chrome.storage.sync.set({ look: l }), look);
  assert.deepEqual(await colours(), { card: 'rgb(255, 255, 255)', button: 'rgb(37, 101, 157)' });

  // The exam page turns dark, then light again.
  const paint = (background: string) =>
    page.evaluate((b: string) => {
      const style = document.getElementById('theme') ?? document.head.appendChild(document.createElement('style'));
      style.id = 'theme';
      style.textContent = `* { background-color: transparent !important; } body { background-color: ${b} !important; }`;
      document.body.setAttribute('data-theme', b);
    }, background);
  const cardIs = (colour: string) =>
    page.waitForFunction(
      (c: string) => {
        const host = document.querySelector('[data-yo-grader]')!;
        return getComputedStyle(host.shadowRoot!.querySelector('.card')!).backgroundColor === c;
      },
      colour,
      { timeout: 3000 }
    );
  await paint('#15171a');
  await cardIs('rgb(13, 13, 15)');
  await paint('#ffffff');
  await cardIs('rgb(255, 255, 255)');
  await page.close();
});

test('E3: a screenshot that already fits is sent unchanged', async () => {
  const page = await newPage();
  await page.addScriptTag({ content: imagesBundle });
  const result = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(800, 600);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 800, 600);
    ctx.fillStyle = '#000';
    ctx.fillText('x = 2', 20, 40);
    const png = await canvas.convertToBlob({ type: 'image/png' });
    const out = await (window as any).YOImages.shrinkImage(png);
    return { same: out.blob === png, mimeType: out.mimeType };
  });
  assert.deepEqual(result, { same: true, mimeType: 'image/png' });
  await page.close();
});

test('X3: the Options page shows its labels in the saved language and follows the picker', async () => {
  const html = readFileSync(path.join(here, '../options.html'), 'utf8').replace(
    '<script src="options.js"></script>',
    ''
  );
  const page = await newPage();
  await page.setContent(html);
  await page.evaluate(fakeChrome, { language: 'en' });
  await page.addScriptTag({ content: optionsBundle });
  const labels = () =>
    page.evaluate(() => ({
      lang: document.documentElement.lang,
      title: document.title,
      server: document.querySelector('label[for="serverUrl"]')!.textContent,
      language: document.querySelector('label[for="language"]')!.textContent,
      save: document.getElementById('save')!.textContent,
      test: document.getElementById('test')!.textContent,
    }));
  await page.waitForFunction(() => document.documentElement.lang === 'en');
  assert.deepEqual(await labels(), {
    lang: 'en',
    title: 'YO Grader – options',
    server: 'YO Grader server address',
    language: 'Language (feedback and panel)',
    save: 'Save',
    test: 'Test connection',
  });
  await page.selectOption('#language', 'fi');
  assert.deepEqual(await labels(), {
    lang: 'fi',
    title: 'YO Grader – asetukset',
    server: 'YO Grader -palvelimen osoite',
    language: 'Kieli (palaute ja paneeli)',
    save: 'Tallenna',
    test: 'Testaa yhteys',
  });
  await page.click('#save');
  assert.match(await page.textContent('#status'), /^Tallennettu\./);
  // The look and motion are the app's: saving this page leaves them alone.
  const stored = await page.evaluate(() => (window as any).chrome.storage.sync.get({}));
  assert.deepEqual(Object.keys(stored).sort(), ['language', 'serverUrl']);
  await page.close();
});

/** The fixture task's input as the server would have stored it with a grade (T1's `submission`). */
const submissionOf = (task: PageTask, answerText = task.answerText) => ({
  answerText: answerText.trim(),
  questionText: 'Tehtävä',
  hvpText: 'HVP',
  hvpVersion: task.hvpVersion,
  imageCount: task.imageSrcs.length,
});

test('T5: with nothing in the session cache, the panel shows the grade saved on the server', async () => {
  const { page, panel } = await openChemistry('fi', (task) => ({ ...REVISION, submission: submissionOf(task) }));
  await panel.locator('.score').waitFor({ timeout: 5000 });
  assert.equal(await panel.locator('.score').evaluate((el: Element) => el.firstChild!.textContent), '7 / 10 p.');
  assert.equal(await panel.locator('.stale').count(), 0, 'same answer: not stale');
  assert.equal(await panel.locator('button.grade').textContent(), 'Arvioi uudelleen');
  assert.deepEqual(await page.evaluate(() => (window as any).__yo.byTaskPaths), [
    '/api/revisions/by-task?examKey=valkolakki%3Akemia%2Fkevat-2025&questionId=2.1',
  ]);
  // Kept in the session cache, so reopening the HVP doesn't ask the server again.
  const cached = await page.evaluate(() => Object.keys((window as any).__yo.session));
  assert.equal(cached.length, 2);
  await page.close();
});

test('T5: a saved grade for a different answer is marked stale; no saved grade leaves the button alone', async () => {
  const changed = await openChemistry('en', (task) => ({
    ...REVISION,
    submission: submissionOf(task, 'an older answer'),
  }));
  await changed.panel.locator('.score').waitFor({ timeout: 5000 });
  assert.equal(await changed.panel.locator('.stale').textContent(), 'The answer has changed since this grade.');
  await changed.page.close();

  const none = await openChemistry('fi');
  await none.page.waitForFunction(() => (window as any).__yo.byTaskPaths.length === 1);
  await none.page.waitForTimeout(200);
  assert.equal(await none.panel.locator('.score').count(), 0);
  assert.equal(await none.panel.locator('.status').textContent(), '', 'a 404 shows no error');
  assert.equal(await none.panel.locator('button.grade').textContent(), 'Arvioi YO Graderilla');
  await none.page.close();
});

const RICH_REVISION = {
  ...REVISION,
  id: 'rev 42/x',
  grader: { provider: 'DeepSeek', model: 'deepseek-v4-pro', durationMs: 23400 },
  tasks: [
    {
      ...REVISION.tasks[0],
      whatIsCorrect:
        '**Reaktioyhtälö** on *oikein*:\n\n1. lähtöaineet $2KClO_3$\n2. tuotteet\n\n$$\\Delta H < 0$$\n\n<img src=x onerror="window.__xss=1">',
    },
  ],
};

test('T6 + T8 + T3: rich text, the "Open in YO Grader" link and the model footer', async () => {
  const { page, panel } = await openChemistry('fi');
  await page.evaluate(
    (revision: unknown) => ((window as any).__yo.job = { status: 'completed', revision }),
    RICH_REVISION
  );
  await panel.locator('button.grade').click();
  await panel.locator('.score').waitFor({ timeout: 15000 });
  await panel.locator('details[data-section="correct"] summary').click();

  // T6: markdown as elements, math as MathML, and HTML in the text stays text.
  const body = panel.locator('details[data-section="correct"] .body');
  assert.equal(await body.locator('p > strong').first().textContent(), 'Reaktioyhtälö');
  assert.equal(await body.locator('p > em').textContent(), 'oikein');
  assert.equal(await body.locator('ol > li').count(), 2);
  assert.equal(await body.locator('ol > li math').count(), 1);
  assert.equal(await body.locator('.math-display math').count(), 1);
  assert.equal(await body.locator('img').count(), 0);
  assert.match(await body.textContent(), /<img src=x onerror=/);
  assert.equal(await page.evaluate(() => (window as any).__xss), undefined);
  assert.doesNotMatch(await body.textContent(), /\*\*/);

  // T8: the link opens the grade in the app, in a new tab.
  const link = panel.locator('a.open-app');
  assert.equal(await link.textContent(), 'Avaa YO Graderissa ↗');
  assert.equal(await link.getAttribute('href'), 'http://localhost:3000/#/answers/rev%2042%2Fx');
  assert.equal(await link.getAttribute('target'), '_blank');
  assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');

  // T3: which model graded.
  assert.equal(await panel.locator('.footer .grader').textContent(), 'Arvioija: DeepSeek · deepseek-v4-pro · 23 s');

  // Both follow the language and a new server address.
  await setLanguage(page, 'en');
  assert.equal(await link.textContent(), 'Open in YO Grader ↗');
  assert.equal(await panel.locator('.footer .grader').textContent(), 'Graded by: DeepSeek · deepseek-v4-pro · 23 s');
  await page.evaluate(() => (window as any).chrome.storage.sync.set({ serverUrl: 'http://127.0.0.1:3001/' }));
  assert.equal(await link.getAttribute('href'), 'http://127.0.0.1:3001/#/answers/rev%2042%2Fx');

  if (SCREENSHOT_DIR) await panel.screenshot({ path: path.join(SCREENSHOT_DIR, 'panel-rich.png') });
  await page.close();
});

test('T13 + T16: the panel shows the corrected points and what the grade cost', async () => {
  const { page, panel } = await openChemistry('fi');
  const max = REVISION.maxScore;
  const revision = {
    ...RICH_REVISION,
    totalScore: 0,
    correction: { totalScore: max, correctedAt: '2026-01-01T10:00:00Z' },
    grader: { ...RICH_REVISION.grader, usage: { inputTokens: 1, outputTokens: 1, costUsd: 0.0128 } },
  };
  await page.evaluate((r: unknown) => ((window as any).__yo.job = { status: 'completed', revision: r }), revision);
  await panel.locator('button.grade').click();
  await panel.locator('.score').waitFor({ timeout: 15000 });
  assert.equal(await panel.locator('.score').textContent(), `${max} / ${max} p.Korjasit pisteet`);
  assert.match((await panel.locator('.footer .grader').textContent())!, / · 23 s · 1,3\s¢$/);
  await setLanguage(page, 'en');
  assert.match((await panel.locator('.score').textContent())!, /You corrected the points$/);
  assert.match((await panel.locator('.footer .grader').textContent())!, / · 23 s · 1\.3¢$/);
  await page.close();
});

test('X5: the panel shows the attempts and the error type, in both languages', async () => {
  const { page, panel } = await openChemistry('fi');
  const revision = {
    ...RICH_REVISION,
    totalScore: 7,
    attempts: [
      { createdAt: '2026-01-01T00:00:00Z', totalScore: 4, maxScore: 10, answerChanged: true },
      { createdAt: '2026-01-02T00:00:00Z', totalScore: 5.5, maxScore: 10, answerChanged: false },
    ],
    createdAt: '2026-01-03T00:00:00Z',
    tasks: [{ ...RICH_REVISION.tasks[0], errorClassification: 'missing_justification' }],
  };
  await page.evaluate((r: unknown) => ((window as any).__yo.job = { status: 'completed', revision: r }), revision);
  await panel.locator('button.grade').click();
  await panel.locator('.score').waitFor({ timeout: 15000 });
  assert.equal(await panel.locator('.attempts').textContent(), 'Yritys 3: 4 → 5,5 → 7 p. (sama vastaus)');
  assert.equal(await panel.locator('.error-type').textContent(), 'Virhetyyppi: Perustelu puuttuu');
  if (SCREENSHOT_DIR) {
    await panel.locator('details[data-section="lost"] summary').click();
    await panel.screenshot({ path: path.join(SCREENSHOT_DIR, 'panel-attempts.png') });
  }
  await setLanguage(page, 'en');
  assert.match((await panel.locator('.attempts').textContent())!, /^Attempt 3: .*\(same answer\)$/);
  assert.equal(await panel.locator('.error-type').textContent(), 'Error type: Missing justification');
  await page.close();
});

/** Opens the other two HVPs of the chemistry fixture too. Their tasks have no answer yet. */
async function openAllHvps(page: any) {
  await page.evaluate(() => {
    document.querySelectorAll('.e-grading-instruction:not(.e-grading-instruction--open)').forEach((gi, i) => {
      gi.insertAdjacentHTML('beforeend', `<div class="e-grading-instruction__content">HVP ${i}: 5 p.</div>`);
      gi.classList.add('e-grading-instruction--open');
    });
  });
  await page.locator('[data-yo-grader]').nth(2).waitFor();
}

/** Types an answer into every empty answer field. */
async function answerAll(page: any) {
  await page.evaluate(() => {
    for (const answer of document.querySelectorAll('.text-answer')) {
      if (answer.textContent!.trim()) continue;
      answer.textContent = 'Kaliumkloridi liukenee veteen.';
      answer.dispatchEvent(new InputEvent('input', { bubbles: true }));
    }
  });
}

test('X7: one button grades every open task that needs it, one after another, from the top of the page', async () => {
  const { page, panel } = await openChemistry('fi');
  const all = page.locator('[data-yo-grader] button.grade-all:visible');
  assert.equal(await all.count(), 0, 'no button for one open task');
  await openAllHvps(page);
  assert.equal(await all.count(), 0, 'nor for open tasks without an answer');
  await answerAll(page);
  await all.waitFor();
  assert.equal(await all.textContent(), 'Arvioi kaikki avoimet (3)');
  const count = 3;
  assert.equal(await panel.first().locator('button.grade-all').isVisible(), true, 'it is in the topmost panel');

  await all.click();
  await page.waitForFunction(() => (window as any).__yo.polls >= 1, null, { timeout: 15000 });
  assert.equal(await page.evaluate(() => (window as any).__yo.posts.length), 1, 'the next one waits for the first');
  assert.equal(await all.count(), 0);
  assert.equal(await panel.locator('.status.note').count(), count - 1);
  if (SCREENSHOT_DIR) await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'grade-all.png'), fullPage: true });
  assert.match((await panel.locator('.status.note').first().textContent())!, /^Jonossa/);

  await page.evaluate((r: unknown) => ((window as any).__yo.job = { status: 'completed', revision: r }), REVISION);
  await page.waitForFunction((n: number) => (window as any).__yo.posts.length === n, count, { timeout: 20000 });
  await panel
    .locator('.score')
    .nth(count - 1)
    .waitFor({ timeout: 15000 });
  const sent: string[] = await page.evaluate(() => (window as any).__yo.posts.map((p: any) => p.questionId));
  assert.equal(new Set(sent).size, count);
  assert.deepEqual(
    sent,
    [...sent].sort((a, b) => a.localeCompare(b, 'fi', { numeric: true })),
    'in page order'
  );
  assert.equal(await all.count(), 0, 'nothing left to grade');
  await page.close();
});

test('X7: a task the student grades on their own while it waits keeps running when the run is cancelled', async () => {
  const { page, panel } = await openChemistry('fi');
  await openAllHvps(page);
  await answerAll(page);
  await page.locator('[data-yo-grader] button.grade-all:visible').click();
  await page.waitForFunction(() => (window as any).__yo.posts.length === 1, null, { timeout: 15000 });
  await panel.nth(2).locator('button.grade').click();
  await page.waitForFunction(() => (window as any).__yo.posts.length === 2, null, { timeout: 15000 });
  await panel.nth(0).locator('button.cancel').click();
  assert.equal(await panel.nth(1).locator('.status').textContent(), '', 'the waiting one is free again');
  assert.equal(await panel.nth(2).locator('button.cancel').isVisible(), true);
  await page.evaluate((r: unknown) => ((window as any).__yo.job = { status: 'completed', revision: r }), REVISION);
  await panel.nth(2).locator('.score').waitFor({ timeout: 15000 });
  assert.equal(await page.evaluate(() => (window as any).__yo.posts.length), 2);
  await page.close();
});

test('X7: Cancel ends the run, and so does a server that does not answer', async () => {
  const { page, panel } = await openChemistry('en');
  const all = page.locator('[data-yo-grader] button.grade-all:visible');
  await openAllHvps(page);
  await answerAll(page);
  await all.click();
  await page.waitForFunction(() => (window as any).__yo.polls >= 1, null, { timeout: 15000 });
  await panel.locator('button.cancel:visible').click();
  await all.waitFor();
  assert.equal(await panel.locator('.status.note').count(), 1, 'only the cancelled one has a note');

  await page.evaluate(() => ((window as any).__yo.down = true));
  await all.click();
  await panel.locator('.status.error').waitFor({ timeout: 15000 });
  await all.waitFor();
  assert.equal(await panel.locator('.status.error').count(), 1, 'the others are not tried');
  assert.equal(await page.evaluate(() => (window as any).__yo.posts.length), 1);
  await page.close();
});

test('0.2.1: Report a problem sends the note with the grade id and page, then says where it was saved', async () => {
  const { page, panel } = await openChemistry('fi', (task) => ({ ...REVISION, submission: submissionOf(task) }));
  await panel.locator('.score').waitFor({ timeout: 5000 });
  const toggle = panel.locator('.report button.link');
  assert.equal(await toggle.textContent(), 'Ilmoita ongelmasta');
  assert.equal(await panel.locator('.report-box').isVisible(), false);

  await toggle.click();
  const send = panel.locator('button.report-send');
  assert.equal(await send.isDisabled(), true, 'nothing to send without a note');
  await panel.locator('.report-box textarea').fill('Tehtävä on 12 p., arvio 4 / 4');
  await send.click();
  await panel.locator('.report-msg').filter({ hasText: 'data/bug-reports.txt' }).waitFor({ timeout: 5000 });

  const [report] = await page.evaluate(() => (window as any).__yo.reports);
  assert.equal(report.note, 'Tehtävä on 12 p., arvio 4 / 4');
  assert.equal(report.source, 'panel');
  assert.equal(report.revisionId, 'r1');
  assert.match(report.context.pageUrl, /^https:\/\/valkolakki\.com\//);
  assert.equal(report.context.uiLanguage, 'fi');
  assert.equal(await panel.locator('.report-box textarea').inputValue(), '', 'note cleared after saving');

  await setLanguage(page, 'en');
  assert.equal(await toggle.textContent(), 'Report a problem');
  assert.match(await panel.locator('.report-msg').textContent(), /^Saved to data\/bug-reports\.txt/);
  await page.close();
});

test('an answer with an equation whose LaTeX cannot be read is not sent', async () => {
  const unreadable = (html: string) => {
    const equation =
      '<img data-math-image="" initialized="" src="/math.svg?latex=H_%7B2O%7D" class="equation" data-latex="H_{2O}" alt="H_{2O}">';
    assert.ok(html.includes(equation), 'the chemistry fixture has this equation');
    return html.replace(
      equation,
      '<img data-math-image="" initialized="" src="" class="equation" data-latex="" alt="">'
    );
  };
  const { page, panel } = await openChemistry('fi', undefined, unreadable);
  await panel.locator('button.grade').click();
  const error = panel.locator('.status.error');
  await error.waitFor({ timeout: 5000 });
  assert.match(await error.textContent(), /^Vastauksen kaavoja ei voitu lukea \(lukematta: 1\)\./);
  assert.equal(await panel.locator('.report button.link').isVisible(), true, 'the error offers Report a problem');
  assert.deepEqual(await page.evaluate(() => (window as any).__yo.posts), [], 'nothing was sent');

  await setLanguage(page, 'en');
  assert.match(await error.textContent(), /^Some equations in the answer couldn't be read \(1 unread\)\./);
  await page.close();
});

test('T11: after the extension updated under the page, grading asks for a page reload', async () => {
  const { page, panel } = await openChemistry('fi');
  await page.evaluate(() => ((window as any).__yo.invalidated = true));
  await panel.locator('button.grade').click();
  const error = panel.locator('.status.error');
  await error.waitFor({ timeout: 15000 });
  assert.match(await error.textContent(), /^YO Grader päivittyi\. Lataa tämä sivu uudelleen/);
  await setLanguage(page, 'en');
  assert.match(await error.textContent(), /^YO Grader was updated\. Reload this page/);
  await page.close();
});

test('T3: a grade without grader info has no model line', async () => {
  const { page, panel } = await openChemistry('fi');
  await page.evaluate((revision: unknown) => ((window as any).__yo.job = { status: 'completed', revision }), REVISION);
  await panel.locator('button.grade').click();
  await panel.locator('.score').waitFor({ timeout: 15000 });
  assert.equal(await panel.locator('.footer .grader').count(), 0);
  assert.equal(await panel.locator('a.open-app').getAttribute('href'), 'http://localhost:3000/#/answers/r1');
  await page.close();
});

/** Replaces the chemistry fixture's one pasted screenshot with the ones named (`small…` loads, `missing…` is a 404). */
const withScreenshots = (names: string[]) => (html: string) => {
  const screenshot = '<img src="/ktp/authorized/screenshot/1796470691_9ded7d7fdcbb4d938a6044c89abfe986">';
  assert.ok(html.includes(screenshot), 'the chemistry fixture has this screenshot');
  return html.replace(screenshot, names.map((name) => `<img src="/ktp/authorized/screenshot/${name}">`).join(''));
};

test('E4: the panel says how many screenshots were left out, also when the grade is shown again', async () => {
  const { page, panel } = await openChemistry('fi', undefined, withScreenshots(['small1', 'missing2', 'small3']));
  await panel.locator('button.grade').click();
  await page.waitForFunction(() => (window as any).__yo.posts.length === 1, null, { timeout: 15000 });
  const body = await page.evaluate(() => (window as any).__yo.posts[0]);
  assert.equal(body.answerImages.length, 2);
  assert.match(body.answerText, /\[kuva 3\]/);

  // What the server saves: the answer text and the number of images that arrived.
  const revision = {
    ...REVISION,
    submission: { answerText: body.answerText.trim(), questionText: 'q', hvpText: 'h', imageCount: 2 },
  };
  await page.evaluate((revision: unknown) => ((window as any).__yo.job = { status: 'completed', revision }), revision);
  const badge = panel.locator('.skipped-images');
  await badge.waitFor({ timeout: 15000 });
  assert.equal(await badge.textContent(), '1 kuva jäi pois arvioinnista.');
  assert.equal(await panel.locator('.stale').count(), 0);
  if (SCREENSHOT_DIR) await panel.screenshot({ path: path.join(SCREENSHOT_DIR, 'panel-skipped.png') });
  await setLanguage(page, 'en');
  assert.equal(await badge.textContent(), '1 image was left out of this grade.');

  // Close and reopen the HVP: the grade from the session cache still says so.
  const toggleHvp = (open: boolean) =>
    page.evaluate(
      ({ block, openClass, open }: { block: string; openClass: string; open: boolean }) => {
        const w = window as any;
        w.__hvp ??= document.querySelector(`${block}.${openClass}`);
        w.__hvp.classList.toggle(openClass, open);
      },
      { block: SELECTORS.gradingInstruction, openClass: SELECTORS.gradingInstructionOpen, open }
    );
  await toggleHvp(false);
  await panel.waitFor({ state: 'detached' });
  await toggleHvp(true);
  await badge.waitFor({ timeout: 5000 });
  assert.equal(await badge.textContent(), '1 image was left out of this grade.');
  await page.close();
});

test('E4: screenshots after the eighth are counted as left out', async () => {
  const names = Array.from({ length: 10 }, (_, i) => `small${i + 1}`);
  const { page, panel } = await openChemistry('fi', undefined, withScreenshots(names));
  await page.evaluate((revision: unknown) => ((window as any).__yo.job = { status: 'completed', revision }), REVISION);
  await panel.locator('button.grade').click();
  await panel.locator('.score').waitFor({ timeout: 15000 });
  assert.equal(await page.evaluate(() => (window as any).__yo.posts[0].answerImages.length), 8);
  assert.equal(await panel.locator('.skipped-images').textContent(), '2 kuvaa jäi pois arvioinnista.');
  await page.close();
});

test('E4: a grade restored from the server says what was left out and is not marked as changed', async () => {
  const saved = (skipped: number) => (task: PageTask) => ({
    ...REVISION,
    submission: { ...submissionOf(task), imageCount: task.imageSrcs.length - skipped },
  });
  const [partial, complete] = await Promise.all([
    openChemistry('fi', saved(1), withScreenshots(['small1', 'missing2'])),
    openChemistry('fi', saved(0), withScreenshots(['small1', 'small2'])),
  ]);
  await partial.panel.locator('.score').waitFor({ timeout: 5000 });
  assert.equal(await partial.panel.locator('.skipped-images').textContent(), '1 kuva jäi pois arvioinnista.');
  assert.equal(await partial.panel.locator('.stale').count(), 0);
  await complete.panel.locator('.score').waitFor({ timeout: 5000 });
  assert.equal(await complete.panel.locator('.skipped-images').count(), 0);
  assert.equal(await complete.panel.locator('.stale').count(), 0);
  await Promise.all([partial.page.close(), complete.page.close()]);
});

test('X4: when the server is down, the panel shows how to start this install, or both ways when unknown', async () => {
  const { page, panel } = await openChemistry('fi');
  const error = panel.locator('.status.error');
  const gradeWith = async (installKind: string | null) => {
    await page.evaluate((installKind: string | null) => {
      const yo = (window as any).__yo;
      yo.down = true;
      yo.local.installKind = installKind;
    }, installKind);
    await panel.locator('button.grade').click();
    await panel.locator('button.grade:enabled').waitFor({ timeout: 15000 });
    return error.textContent();
  };
  const unknown = await gradeWith(null);
  assert.match(unknown, /ei vastaa osoitteessa http:\/\/localhost:3000/);
  assert.match(unknown, /YO Grader -kansiosta: Start YO Grader\.bat tai npm run dev\n/);
  assert.match(await gradeWith('portable'), /YO Grader -kansiosta: Start YO Grader\.bat\n/);
  assert.match(await gradeWith('source'), /YO Grader -kansiosta: npm run dev\n/);
  await setLanguage(page, 'en');
  assert.match(await error.textContent(), /Start it from the YO Grader folder: npm run dev\n/);
  await page.close();
});

async function testConnection(
  language: 'fi' | 'en',
  health: { status: number; json: unknown } | 'down',
  manifestVersion?: string,
  local: Record<string, unknown> = {}
) {
  const html = readFileSync(path.join(here, '../options.html'), 'utf8').replace(
    '<script src="options.js"></script>',
    ''
  );
  const page = await newPage();
  await page.route('http://localhost:3000/api/health', (route: any) =>
    health === 'down'
      ? route.abort()
      : route.fulfill({
          status: health.status,
          contentType: 'application/json',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: JSON.stringify(health.json),
        })
  );
  await page.setContent(html);
  await page.evaluate(fakeChrome, { language, manifestVersion, local });
  await page.addScriptTag({ content: optionsBundle });
  await page.waitForFunction((lang: string) => document.documentElement.lang === lang, language);
  await page.click('#test');
  await page.waitForFunction(() => document.getElementById('status')!.textContent !== '');
  const status = await page.evaluate(() => ({
    text: document.getElementById('status')!.textContent,
    kind: document.getElementById('status')!.className,
  }));
  // X4: the start step(s) shown under the server address, and what was remembered.
  const hint = (await page.locator('p.hint:has([data-install])').innerText()).replace(/\s+/g, ' ').trim();
  const installKind = await page.evaluate(() => (window as any).__yo.local.installKind);
  await page.close();
  return { status, hint, installKind };
}

test('T10 + T25: "Test connection" shows the server version and the DeepSeek key, and never Gemini', async () => {
  const { status: deepseek } = await testConnection('fi', {
    status: 200,
    json: { status: 'ok', version: '0.2.0', providers: { deepseek: true, gemini: false } },
  });
  assert.deepEqual(deepseek, {
    kind: 'ok',
    text: [
      'Yhteys toimii: http://localhost:3000',
      'YO Grader -versio: 0.2.0',
      'API-avain:',
      '  DeepSeek: ✔ avain asetettu',
    ].join('\n'),
  });

  // A server from before Gemini was removed can still report its key; DeepSeek's is the one that counts.
  const { status: gemini } = await testConnection('en', {
    status: 200,
    json: { status: 'ok', version: '0.2.0', providers: { deepseek: false, gemini: true } },
  });
  assert.equal(gemini.kind, 'warn');
  assert.match(gemini.text, /DeepSeek: ✘ no key\n/);
  assert.doesNotMatch(gemini.text, /gemini/i);

  const { status: noKeys } = await testConnection('en', {
    status: 200,
    json: { status: 'ok', version: '0.2.0', providers: { deepseek: false, gemini: false } },
  });
  assert.equal(noKeys.kind, 'warn');
  assert.match(noKeys.text, /YO Grader version: 0\.2\.0/);
  assert.match(noKeys.text, /No API key is set: add your DeepSeek key on YO Grader's Setup page/);
  assert.doesNotMatch(noKeys.text, /gemini/i);

  const { status: old } = await testConnection('en', { status: 200, json: { status: 'ok', timestamp: 'now' } });
  assert.equal(old.kind, 'ok');
  assert.match(old.text, /Connection works: .*\n.*older YO Grader/);

  assert.equal((await testConnection('en', 'down')).status.kind, 'error');
});

test('X4: Options remembers the install and shows its start step, or both while it is unknown', async () => {
  const health = (installKind?: string) => ({
    status: 200,
    json: { status: 'ok', version: '0.4.0', providers: { deepseek: true, gemini: false }, installKind },
  });
  const [portable, source, unknownDown, portableDown] = await Promise.all([
    testConnection('fi', health('portable')),
    testConnection('en', health('source'), undefined, { installKind: 'portable' }),
    testConnection('en', 'down'),
    testConnection('fi', 'down', undefined, { installKind: 'portable' }),
  ]);
  assert.equal(portable.installKind, 'portable');
  assert.equal(portable.hint, 'Käynnistä palvelin YO Grader -kansiosta: Start YO Grader.bat');
  assert.equal(source.installKind, 'source');
  assert.equal(source.hint, 'Start the server from the YO Grader folder: npm run dev');

  assert.match(unknownDown.status.text, /Start it from the YO Grader folder: Start YO Grader\.bat or npm run dev$/);
  assert.equal(unknownDown.hint, 'Start the server from the YO Grader folder: Start YO Grader.bat or npm run dev');
  assert.match(portableDown.status.text, /YO Grader -kansiosta: Start YO Grader\.bat$/);
  assert.equal(portableDown.installKind, 'portable', 'a server that is down changes nothing');
});

test('T11: "Test connection" says when the YO Grader folder has a newer extension than the one Chrome runs', async () => {
  const health = {
    status: 200,
    json: { status: 'ok', version: '0.4.2', providers: { deepseek: true, gemini: false }, extensionVersion: '0.4.2' },
  };
  const { status: stale } = await testConnection('en', health, '0.4.1');
  assert.equal(stale.kind, 'warn');
  assert.match(stale.text, /This extension is version 0\.4\.1, but your YO Grader folder has 0\.4\.2/);
  const { status: fresh } = await testConnection('fi', health, '0.4.2');
  assert.equal(fresh.kind, 'ok');
  assert.doesNotMatch(fresh.text, /0\.4\.1/);
});

test('T28: an opened exam is sent once with its tasks; again at the next opened HVP when the server was down', async () => {
  const { page } = await openChemistry('fi');
  const sent = () => page.evaluate(() => (window as any).__yo.taskIndex);
  const toggle = (open: boolean) =>
    page.evaluate((open: boolean) => {
      document.querySelector('.e-grading-instruction')!.classList.toggle('e-grading-instruction--open', open);
    }, open);
  await page.evaluate(() => ((window as any).__yo.down = true));
  await page.waitForTimeout(2600);
  assert.deepEqual(await sent(), []);
  await page.evaluate(() => ((window as any).__yo.down = false));
  await toggle(false);
  await page.locator('[data-yo-grader]').waitFor({ state: 'detached' });
  await toggle(true);
  await page.waitForFunction(() => (window as any).__yo.taskIndex.length > 0, null, { timeout: 5000 });
  const [body] = await sent();
  assert.equal(body.examKey, 'valkolakki:kemia/kevat-2025');
  assert.equal(body.subject, 'chemistry');
  assert.equal(body.tasks[0].taskId, '2.1');
  assert.ok(body.tasks[0].text.length > 50);
  assert.ok(!JSON.stringify(body).includes('hvpText'));
  // A change on the page doesn't send it again.
  await toggle(false);
  await toggle(true);
  await page.waitForTimeout(2600);
  assert.equal((await sent()).length, 1);
  await page.close();
});
