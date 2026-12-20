/** T11: the update routes: status, check, install (restart), rollback, settings, and the 409 during grading. */
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { RevisionGradingResult } from '@contract/types';
import { createApp } from '../app';
import { createRevisionStore } from '../storage';
import { readJson, updatePaths, writeJsonAtomic, type StagedInfo } from '../update/layout';
import { createUpdateService } from '../update/service';
import { makeInstall, makeRelease, releaseFetch } from '../update/testkit';

const servers: http.Server[] = [];
after(() => servers.forEach((s) => s.close()));

async function start({ release = makeRelease('0.4.2'), hasLauncher = true, grade }: any = {}) {
  const root = makeInstall('0.4.1');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yo-grader-update-routes-'));
  const restarts: number[] = [];
  const update = createUpdateService({
    appDir: path.join(root, 'app'),
    install: { kind: 'portable', version: '0.4.1', repo: 'test/yo', node: '22.12.0' },
    currentVersion: '0.4.1',
    hasLauncher,
    fetch: releaseFetch(() => release).fetch,
    log: () => {},
  });
  const app = createApp({
    port: 3000,
    store: createRevisionStore(path.join(dir, 'revisions.json')),
    syncStateFile: path.join(dir, 'sync.json'),
    update,
    version: '0.4.1',
    restart: () => restarts.push(Date.now()),
    grade,
  });
  const server = http.createServer(app);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const request = (method: string, urlPath: string, body?: unknown, headers: Record<string, string> = {}) =>
    new Promise<{ status: number; json: any }>((resolve, reject) => {
      const req = http.request(
        {
          host: '127.0.0.1',
          port,
          method,
          path: urlPath,
          headers: { host: 'localhost:3000', 'content-type': 'application/json', ...headers },
        },
        (res) => {
          let data = '';
          res.on('data', (chunk) => (data += chunk));
          res.on('end', () => resolve({ status: res.statusCode!, json: JSON.parse(data) }));
        }
      );
      req.on('error', reject);
      if (body !== undefined) req.write(JSON.stringify(body));
      req.end();
    });
  return { root, paths: updatePaths(root), request, restarts, update };
}

const waitFor = async (condition: () => boolean, ms = 2000) => {
  const end = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};

test('GET /api/update and POST /api/update/check return UpdateStatus', async () => {
  const { request, update } = await start();
  const first = await request('GET', '/api/update');
  assert.equal(first.status, 200);
  assert.equal(first.json.success, true);
  assert.equal(first.json.status.current, '0.4.1');
  assert.equal(first.json.status.installKind, 'portable');

  const checked = await request('POST', '/api/update/check');
  assert.equal(checked.json.status.latest.version, '0.4.2');
  await update.check({ wait: true });
  const staged = await request('GET', '/api/update');
  assert.equal(staged.json.status.state, 'staged');
});

test('health reports the install kind and the extension version on disk', async () => {
  const { request } = await start();
  const health = await request('GET', '/api/health');
  assert.equal(health.json.version, '0.4.1');
  assert.equal(health.json.installKind, 'portable');
  assert.equal(health.json.extensionVersion, '0.4.1');
});

test('POST /api/update/install marks the update and restarts after replying', async () => {
  const { request, restarts, paths, update } = await start({ release: makeRelease('0.5.0') });
  await update.check({ wait: true });
  const res = await request('POST', '/api/update/install');
  assert.equal(res.status, 200);
  assert.equal(res.json.restarting, true);
  assert.equal(res.json.status.staged.appliesOnStart, true);
  assert.equal(readJson<StagedInfo>(paths.stagedInfo)?.appliesOnStart, true);
  await waitFor(() => restarts.length === 1);
});

test('install is a 409 while an answer is being graded, and a 400 without the launcher', async () => {
  let finish!: () => void;
  const grade = () =>
    new Promise<RevisionGradingResult>((resolve) => {
      finish = () =>
        resolve({
          id: 'r',
          createdAt: new Date().toISOString(),
          totalScore: 1,
          maxScore: 1,
          tasks: [],
          confidence: 'High',
        });
    });
  const { request, restarts, update } = await start({ grade });
  await update.check({ wait: true });
  const graded = await request('POST', '/api/grade-answer', {
    subject: 'math',
    examKey: 'e',
    questionId: '1',
    answerText: 'x = 2',
    hvpText: 'x = 2',
    questionText: 'Solve',
  });
  assert.equal(graded.status, 202, JSON.stringify(graded.json));
  const busy = await request('POST', '/api/update/install');
  assert.equal(busy.status, 409);
  assert.match(busy.json.error, /grading in progress/);
  finish();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal((await request('POST', '/api/update/install')).status, 200);
  await waitFor(() => restarts.length === 1);

  const noLauncher = await start({ hasLauncher: false });
  await noLauncher.update.check({ wait: true });
  const refused = await noLauncher.request('POST', '/api/update/install');
  assert.equal(refused.status, 400);
  assert.match(refused.json.error, /Start YO Grader\.bat/);
  assert.equal(noLauncher.restarts.length, 0);
});

test('rollback needs a previous version; settings validate; acknowledge clears', async () => {
  const { request, restarts, paths } = await start();
  const none = await request('POST', '/api/update/rollback');
  assert.equal(none.status, 400);
  fs.mkdirSync(paths.previous, { recursive: true });
  writeJsonAtomic(paths.previousInfo, { version: '0.4.0' });
  const back = await request('POST', '/api/update/rollback');
  assert.equal(back.status, 200);
  assert.equal(back.json.restarting, true);
  assert.deepEqual(readJson(paths.request), { action: 'rollback' });
  await waitFor(() => restarts.length === 1);

  assert.equal((await request('PUT', '/api/update/settings', { autoInstallFixes: 'no' })).status, 400);
  const off = await request('PUT', '/api/update/settings', { autoInstallFixes: false });
  assert.equal(off.json.status.autoInstallFixes, false);

  writeJsonAtomic(paths.state, { justUpdated: { from: '0.4.0', to: '0.4.1' } });
  assert.deepEqual((await request('GET', '/api/update')).json.status.justUpdated, { from: '0.4.0', to: '0.4.1' });
  assert.equal((await request('POST', '/api/update/acknowledge')).json.status.justUpdated, undefined);
});

test('other websites cannot trigger an update', async () => {
  const { request, restarts, update } = await start();
  await update.check({ wait: true });
  const res = await request('POST', '/api/update/install', undefined, { origin: 'https://evil.example' });
  assert.equal(res.status, 403);
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(restarts.length, 0);
});
