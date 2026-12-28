import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';
import { createApp, type AppOptions } from './app';
import type { GradeTypedAnswerParams } from './grading/types';
import { createRevisionStore } from './storage';
import { createTaskIndexStore } from './taskIndex/store';
import { describeExtensionAccess, PINNED_EXTENSION_ID } from './security';
import type { RevisionGradingResult, TaskIndexTask } from '@contract/types';

const servers: http.Server[] = [];
after(() => servers.forEach((s) => s.close()));

function tempStore(content?: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yo-grader-app-'));
  const file = path.join(dir, 'revisions.json');
  if (content !== undefined) fs.writeFileSync(file, content);
  return { file, store: createRevisionStore(file) };
}

/** Starts the app on a free port; requests send Host localhost:3000 unless told otherwise. */
async function start(options: AppOptions = {}) {
  const syncStateFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'yo-grader-sync-state-')), 'sync.json');
  const app = createApp({ port: 3000, store: tempStore().store, syncStateFile, ...options });
  const server = http.createServer(app);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return (
    method: string,
    urlPath: string,
    { headers = {}, body }: { headers?: Record<string, string>; body?: string } = {}
  ) =>
    new Promise<{ status: number; json: any; raw: string; headers: http.IncomingHttpHeaders }>((resolve, reject) => {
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
          res.on('end', () => {
            let json: any = null;
            try {
              json = JSON.parse(data);
            } catch {
              json = data;
            }
            resolve({ status: res.statusCode!, json, raw: data, headers: res.headers });
          });
        }
      );
      req.on('error', reject);
      if (body !== undefined) req.write(body);
      req.end();
    });
}

test('T10: health returns HealthResponse, providers from which keys exist, never their values', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'));
  const request = await start({ env: { DEEPSEEK_API_KEY: 'sk-secret-value', GEMINI_API_KEY: '' } });
  const res = await request('GET', '/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.json.status, 'ok');
  assert.equal(res.json.version, pkg.version);
  assert.deepEqual(res.json.providers, { deepseek: true, gemini: false });
  assert.ok(res.json.timestamp);
  assert.ok(!res.raw.includes('sk-secret-value'));

  const none = await (await start({ env: {} }))('GET', '/api/health');
  assert.deepEqual(none.json.providers, { deepseek: false, gemini: false });
  // T25: Gemini doesn't grade any more, so its key counts for nothing.
  const gemini = await (await start({ env: { GEMINI_API_KEY: 'b' } }))('GET', '/api/health');
  assert.deepEqual(gemini.json.providers, { deepseek: false, gemini: false });
});

test('L1: GET /api/revisions on a corrupt file is a 500 that says the file is unreadable', async () => {
  const { file, store } = tempStore('{"broken": ');
  fs.writeFileSync(`${file}.bak`, '[]');
  const request = await start({ store });
  const res = await request('GET', '/api/revisions');
  assert.equal(res.status, 500);
  assert.equal(res.json.success, false);
  assert.match(res.json.error, /revisions\.json is unreadable/);
  assert.match(res.json.error, /revisions\.json\.bak/);
  assert.equal(fs.readFileSync(file, 'utf8'), '{"broken": ');
});

test('L5: a body over the JSON limit is a 413 with a clear message', async () => {
  const request = await start({ jsonLimit: '1kb' });
  const res = await request('POST', '/api/grade-answer', { body: JSON.stringify({ hvpText: 'x'.repeat(5000) }) });
  assert.equal(res.status, 413);
  assert.equal(res.json.success, false);
  assert.match(res.json.error, /^The answer's images are too large/);
});

test('L6a: an unknown Host header is a 403 on every route', async () => {
  const request = await start();
  for (const urlPath of ['/api/health', '/api/revisions', '/', '/index.html']) {
    const res = await request('GET', urlPath, { headers: { host: 'evil.example:3000' } });
    assert.equal(res.status, 403, urlPath);
  }
  assert.equal((await request('GET', '/api/health', { headers: { host: 'localhost:3001' } })).status, 403);
  assert.equal((await request('GET', '/api/health', { headers: { host: '127.0.0.1:3000' } })).status, 200);
  assert.equal((await request('GET', '/api/health', { headers: { host: 'LOCALHOST:3000' } })).status, 200);
});

test('L11: without EXTENSION_ID only YO Grader itself may connect: no other extension, no other website', async () => {
  for (const extensionId of [undefined, '', '  ']) {
    const request = await start({ extensionId });
    const origin = (o: string) => request('GET', '/api/revisions', { headers: { origin: o } });
    assert.equal((await origin('chrome-extension://oogelnpgkehpmjjmddlbbibeknfimnoh')).status, 200);
    const other = await origin('chrome-extension://abcdefghijklmnop');
    assert.equal(other.status, 403);
    assert.equal(other.json.revisions, undefined);
    assert.equal((await origin('http://localhost:3000')).status, 200);
    assert.equal((await origin('http://127.0.0.1:3000')).status, 200);
    assert.equal((await origin('https://evil.example')).status, 403);
  }
});

test('L11: EXTENSION_ID="*" accepts any extension, and still no other website', async () => {
  const request = await start({ extensionId: '*' });
  const origin = (o: string) => request('GET', '/api/health', { headers: { origin: o } });
  assert.equal((await origin('chrome-extension://abcdefghijklmnop')).status, 200);
  assert.equal((await origin(`chrome-extension://${PINNED_EXTENSION_ID}`)).status, 200);
  assert.equal((await origin('https://evil.example')).status, 403);
});

test('L11: the pinned ID is the one the manifest key gives the extension', () => {
  const manifest = path.join(path.dirname(fileURLToPath(import.meta.url)), '../extension/manifest.json');
  const key = Buffer.from(JSON.parse(fs.readFileSync(manifest, 'utf8')).key, 'base64');
  // Chrome's rule: the first 32 hex digits of the key's SHA-256, written with the letters a to p.
  const hex = crypto.createHash('sha256').update(key).digest('hex').slice(0, 32);
  assert.equal(
    PINNED_EXTENSION_ID,
    hex.replace(/./g, (c) => 'abcdefghijklmnop'[parseInt(c, 16)])
  );
});

test('L6b: with EXTENSION_ID only that extension origin is allowed', async () => {
  const request = await start({ extensionId: 'abcdefghijklmnop' });
  const origin = (o: string) => request('GET', '/api/health', { headers: { origin: o } });
  assert.equal((await origin('chrome-extension://abcdefghijklmnop')).status, 200);
  assert.equal((await origin('chrome-extension://otherextensionid')).status, 403);
  assert.equal((await origin('http://localhost:3000')).status, 200);
});

test('grade-answer: 400 for a bad body, 202 and a completed job with a stubbed grader', async () => {
  const { store } = tempStore();
  const request = await start({
    store,
    grade: async (params) => ({
      id: 'rev_test',
      createdAt: new Date().toISOString(),
      subject: params.subject,
      totalScore: 5,
      maxScore: 6,
      confidence: 'High',
      tasks: [],
    }),
  });
  assert.equal((await request('POST', '/api/grade-answer', { body: '{}' })).status, 400);

  const started = await request('POST', '/api/grade-answer', {
    body: JSON.stringify({ subject: 'math', questionId: '1', answerText: 'x = 2', hvpText: 'x = 2' }),
  });
  assert.equal(started.status, 202);
  assert.equal(started.json.success, true);

  let status: any;
  for (let i = 0; i < 50; i++) {
    status = (await request('GET', `/api/grade-answer/status/${started.json.jobId}`)).json;
    if (status.status !== 'processing') break;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.equal(status.status, 'completed');
  assert.equal(status.revision.id, 'rev_test');
  assert.deepEqual(
    (await store.getRevisions()).map((r) => r.id),
    ['rev_test']
  );
});

test('unknown API routes and malformed JSON get JSON errors', async () => {
  const request = await start();
  const missing = await request('GET', '/api/nope');
  assert.equal(missing.status, 404);
  assert.match(missing.json.error, /API endpoint not found/);
  const malformed = await request('POST', '/api/grade-answer', { body: '{not json' });
  assert.equal(malformed.status, 400);
  assert.equal(malformed.json.success, false);
});

function grade(id: string, createdAt: string, extra: Partial<RevisionGradingResult> = {}): RevisionGradingResult {
  return {
    id,
    createdAt,
    subject: 'math',
    source: 'valkolakki',
    examKey: 'valkolakki:math/2025',
    totalScore: 3,
    maxScore: 6,
    confidence: 'High',
    tasks: [
      {
        taskId: '4',
        score: 3,
        maxScore: 6,
        status: 'completed',
        skills: [{ skill: 'derivatives', performance: 'adequate' }],
        whatIsCorrect: '',
        correctApproach: '',
      },
    ],
    ...extra,
  };
}

test('T5: by-task returns the newest matching grade, 404 when none, 400 without the query', async () => {
  const { store } = tempStore();
  await store.saveRevision(grade('rev_upload', '2026-01-03T00:00:00.000Z', { source: 'upload' }));
  await store.saveRevision(grade('rev_old', '2026-01-01T00:00:00.000Z'));
  await store.saveRevision(grade('rev_new', '2026-01-02T00:00:00.000Z'));
  await store.saveRevision(grade('rev_other', '2026-01-04T00:00:00.000Z', { examKey: 'valkolakki:math/2024' }));
  const request = await start({ store });

  const q = (examKey: string, questionId: string) =>
    `/api/revisions/by-task?examKey=${encodeURIComponent(examKey)}&questionId=${encodeURIComponent(questionId)}`;
  const found = await request('GET', q('valkolakki:math/2025', '4'));
  assert.equal(found.status, 200);
  assert.equal(found.json.success, true);
  assert.equal(found.json.revision.id, 'rev_upload', 'the newest grade with that examKey and task id');

  const missing = await request('GET', q('valkolakki:math/2025', '5'));
  assert.equal(missing.status, 404);
  assert.deepEqual(missing.json, { success: false, error: 'No saved grade for this task.' });

  for (const urlPath of ['/api/revisions/by-task', '/api/revisions/by-task?examKey=x', q('  ', '4')]) {
    const bad = await request('GET', urlPath);
    assert.equal(bad.status, 400, urlPath);
    assert.equal(bad.json.success, false);
  }
});

test('T2: a grading job returns the grade as saved, with the earlier attempt', async () => {
  const { store } = tempStore();
  await store.saveRevision(grade('rev_first', '2026-01-01T00:00:00.000Z'));
  const request = await start({ store, grade: async () => grade('rev_second', '2026-01-02T00:00:00.000Z') });
  const started = await request('POST', '/api/grade-answer', {
    body: JSON.stringify({ subject: 'math', questionId: '4', answerText: 'x = 2', hvpText: 'x = 2' }),
  });
  let status: any;
  for (let i = 0; i < 50; i++) {
    status = (await request('GET', `/api/grade-answer/status/${started.json.jobId}`)).json;
    if (status.status !== 'processing') break;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.equal(status.status, 'completed');
  assert.deepEqual(status.revision.attempts, [{ createdAt: '2026-01-01T00:00:00.000Z', totalScore: 3, maxScore: 6 }]);
});

test('T9: export is an ExportFile download of every grade', async () => {
  const { store } = tempStore();
  await store.saveRevision(grade('rev_1', '2026-01-01T00:00:00.000Z'));
  await store.saveRevision(
    grade('rev_2', '2026-01-02T00:00:00.000Z', { tasks: [{ ...grade('x', '').tasks[0], taskId: '5' }] })
  );
  const res = await (await start({ store }))('GET', '/api/export');
  assert.equal(res.status, 200);
  assert.match(String(res.headers['content-type']), /^application\/json/);
  assert.match(
    String(res.headers['content-disposition']),
    /^attachment; filename="yo-grader-backup-\d{4}-\d{2}-\d{2}\.json"$/
  );
  assert.equal(res.json.version, 1);
  assert.ok(!Number.isNaN(new Date(res.json.exportedAt).getTime()));
  assert.equal(typeof res.json.appVersion, 'string');
  assert.deepEqual(
    res.json.revisions.map((r: any) => r.id),
    ['rev_2', 'rev_1']
  );
});

test('T9: import merges by id and returns counts; an invalid file is a 400 and imports nothing', async () => {
  const { file, store } = tempStore();
  await store.saveRevision(grade('rev_1', '2026-01-02T00:00:00.000Z'));
  const request = await start({ store });

  const exported = {
    version: 1,
    exportedAt: '2026-02-01T00:00:00.000Z',
    revisions: [
      grade('rev_1', '2026-01-01T00:00:00.000Z', { totalScore: 0 }),
      grade('rev_9', '2026-01-09T00:00:00.000Z', { examKey: 'valkolakki:physics/2025' }),
    ],
  };
  const ok = await request('POST', '/api/import', { body: JSON.stringify(exported) });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.json, { success: true, added: 1, replaced: 0, kept: 1 });

  const before = fs.readFileSync(file, 'utf8');
  const bad = await request('POST', '/api/import', {
    body: JSON.stringify({ ...exported, revisions: [grade('rev_new', '2026-03-01T00:00:00.000Z'), { id: 'broken' }] }),
  });
  assert.equal(bad.status, 400);
  assert.equal(bad.json.success, false);
  assert.match(bad.json.error, /Grade 2 \(broken\)/);
  assert.equal(fs.readFileSync(file, 'utf8'), before);

  // A round trip: exporting and importing the same file changes nothing.
  const round = await request('POST', '/api/import', { body: (await request('GET', '/api/export')).raw });
  assert.deepEqual(round.json, { success: true, added: 0, replaced: 0, kept: 2 });
});

test('T9: an exported backup bigger than the grading limit can be imported; over the import limit the 413 is about the backup', async () => {
  const request = await start({ jsonLimit: '1kb', importJsonLimit: '64kb' });
  const backup = (rawReport: string) =>
    JSON.stringify({
      version: 1,
      exportedAt: '2026-02-01T00:00:00.000Z',
      revisions: [grade('rev_big', '2026-01-01T00:00:00.000Z', { rawReport })],
    });

  // Over the 1 kb grading limit, under the import limit: imported.
  const ok = await request('POST', '/api/import', { body: backup('x'.repeat(5000)) });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.json, { success: true, added: 1, replaced: 0, kept: 0 });

  // Over the import limit: a message about the backup, not about an answer's images.
  const tooBig = await request('POST', '/api/import', { body: backup('x'.repeat(100_000)) });
  assert.equal(tooBig.status, 413);
  assert.equal(tooBig.json.success, false);
  assert.match(tooBig.json.error, /^The backup file is too large to import/);

  // Grading keeps its own limit and message.
  const answer = await request('POST', '/api/grade-answer', { body: JSON.stringify({ hvpText: 'x'.repeat(5000) }) });
  assert.equal(answer.status, 413);
  assert.match(answer.json.error, /^The answer's images are too large/);
});

test('L6, L11: the startup line says which extension may connect', () => {
  assert.match(describeExtensionAccess('abcdefghijklmnop'), /^Only the browser extension abcdefghijklmnop may connect/);
  assert.match(describeExtensionAccess('  abc  '), /extension abc may/);
  for (const empty of [undefined, '', '   ']) {
    assert.match(describeExtensionAccess(empty), /^Only YO Grader for Valkolakki \(oogelnpg[a-p]{24}\) may connect/);
  }
  assert.match(describeExtensionAccess('*'), /^Any browser extension may connect \(EXTENSION_ID="\*"\)/);
});

test('0.2.1: bug-report appends the note and debug info to the file and returns the same text', async () => {
  const { store, file } = tempStore();
  await store.saveRevision(grade('rev_bug', '2026-01-01T00:00:00.000Z'));
  const reports = path.join(path.dirname(file), 'nested', 'bug-reports.txt');
  const request = await start({ store, bugReportsFile: reports });

  const first = await request('POST', '/api/bug-report', {
    headers: { origin: `chrome-extension://${PINNED_EXTENSION_ID}` },
    body: JSON.stringify({
      note: 'Should be x / 12',
      source: 'panel',
      revisionId: 'rev_bug',
      context: { pageUrl: 'https://valkolakki.com/x', extensionVersion: '0.2.1', ignored: 'x' },
    }),
  });
  assert.equal(first.status, 200);
  assert.equal(first.json.success, true);
  assert.match(first.json.reportText, /## Note\nShould be x \/ 12/);
  assert.match(first.json.reportText, /Grade id: rev_bug/);
  assert.match(first.json.reportText, /Saved score: 3 \/ 6/);
  assert.match(first.json.reportText, /Page: https:\/\/valkolakki.com\/x/);
  assert.ok(first.json.file.endsWith('bug-reports.txt'));

  const second = await request('POST', '/api/bug-report', {
    body: JSON.stringify({ note: 'Grading failed', source: 'panel', context: { error: 'Timed out' } }),
  });
  assert.equal(second.status, 200);
  assert.match(second.json.reportText, /No saved grade attached/);

  const unknown = await request('POST', '/api/bug-report', {
    body: JSON.stringify({ note: 'Gone', source: 'app', revisionId: 'rev_missing' }),
  });
  assert.equal(unknown.status, 200);
  assert.match(unknown.json.reportText, /Grade rev_missing was not found/);

  const saved = fs.readFileSync(reports, 'utf8');
  assert.ok(saved.includes(first.json.reportText) && saved.includes(second.json.reportText));
  assert.ok(saved.indexOf('Should be x / 12') < saved.indexOf('Grading failed'));
  assert.ok(saved.indexOf('Grading failed') < saved.indexOf('Gone'));
});

test('0.2.1: bug-report without a note or with a bad source is a 400 and saves nothing', async () => {
  const { file } = tempStore();
  const reports = path.join(path.dirname(file), 'bug-reports.txt');
  const request = await start({ bugReportsFile: reports });
  for (const body of [
    { note: '  ', source: 'app' },
    { note: 'x', source: 'email' },
    { note: 'x'.repeat(5001), source: 'app' },
  ]) {
    const res = await request('POST', '/api/bug-report', { body: JSON.stringify(body) });
    assert.equal(res.status, 400);
    assert.equal(res.json.success, false);
  }
  assert.ok(!fs.existsSync(reports));
});

test('0.3.0: sync routes: status, enable (400 for a missing folder), sync now and disable', async () => {
  const request = await start();
  const off = await request('GET', '/api/sync');
  assert.equal(off.status, 200);
  assert.equal(off.json.success, true);
  assert.equal(off.json.status.enabled, false);
  assert.ok(Array.isArray(off.json.status.candidates));

  const missing = await request('POST', '/api/sync/enable', {
    body: JSON.stringify({ folder: path.join(os.tmpdir(), 'yo-grader-no-such-folder', 'x') }),
  });
  assert.equal(missing.status, 400);
  assert.equal(missing.json.success, false);
  assert.match(missing.json.error, /Folder not found/);

  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'yo-grader-route-drive-'));
  const on = await request('POST', '/api/sync/enable', { body: JSON.stringify({ folder }) });
  assert.equal(on.status, 200);
  assert.equal(on.json.status.enabled, true);
  assert.equal(on.json.status.folder, path.join(folder, 'YO Grader'));
  assert.equal(on.json.status.devices[0].current, true);

  const now = await request('POST', '/api/sync/now');
  assert.equal(now.status, 200);
  assert.ok(now.json.status.lastSyncAt);

  const disabled = await request('POST', '/api/sync/disable');
  assert.equal(disabled.json.status.enabled, false);
});

test('T28: an opened exam is labelled once, in the background, and saved without its text', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'yo-grader-app-')), 'task-index.json');
  const asked: TaskIndexTask[][] = [];
  let finish: (labels: Map<string, string[]>) => void = () => {};
  let fail: (error: Error) => void = () => {};
  const label = (_: unknown, tasks: TaskIndexTask[]) => {
    asked.push(tasks);
    return new Promise<Map<string, string[]>>((resolve, reject) => ((finish = resolve), (fail = reject)));
  };
  const env: NodeJS.ProcessEnv = {};
  const request = await start({ env, taskIndex: { store: createTaskIndexStore(file), label } });
  const exam = {
    examKey: 'valkolakki:fysiikka/kevat-2025',
    examTitle: 'FI – Fysiikka, 21.3.2025',
    subject: 'physics',
    mathLevel: 'pitka',
    tasks: [
      { taskId: '2.1', maxScore: 7, text: 'SECRET TASK TEXT' },
      { taskId: '2.2', maxScore: 4, text: 'x' },
      { taskId: '2.2', maxScore: 9, text: 'twice' },
    ],
  };
  const send = (body: unknown = exam) => request('POST', '/api/task-index', { body: JSON.stringify(body) });
  const saved = async () => (await request('GET', '/api/task-index')).json.entries;
  const settled = () => new Promise((resolve) => setTimeout(resolve, 50));

  const noKey = await send();
  assert.equal(noKey.status, 503);
  assert.match(noKey.json.error, /No AI API key is set/);
  env.DEEPSEEK_API_KEY = 'sk-test';

  const first = await send();
  assert.deepEqual([first.status, first.json], [202, { success: true, state: 'labelling' }]);
  assert.equal((await send()).json.state, 'labelling', 'a second tab');
  assert.equal(asked.length, 1, 'is not paid for twice');
  assert.deepEqual(await saved(), []);
  fail(new Error('503'));
  await settled();
  assert.equal(fs.existsSync(file), false, 'nothing is saved when labelling fails');

  await send();
  finish(new Map([['2.1', ['electricity']]]));
  await settled();
  await send();
  assert.deepEqual(
    asked[2].map((t) => t.taskId),
    ['2.2'],
    'only the task without a label'
  );
  finish(new Map([['2.2', []]]));
  await settled();
  const entries = await saved();
  assert.deepEqual(
    entries.map(({ seenAt, ...rest }: any) => rest),
    [
      {
        examKey: exam.examKey,
        examTitle: exam.examTitle,
        subject: 'physics',
        taskId: '2.1',
        maxScore: 7,
        skills: ['electricity'],
      },
      { examKey: exam.examKey, examTitle: exam.examTitle, subject: 'physics', taskId: '2.2', maxScore: 4, skills: [] },
    ]
  );
  assert.ok(Date.parse(entries[0].seenAt) > 0);
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /SECRET/);
  const again = await send();
  assert.deepEqual([again.status, again.json.state, asked.length], [200, 'known', 3]);

  const task = { taskId: '1', text: 'x' };
  for (const bad of [
    null,
    { ...exam, examKey: 'valkolakki:Oma koe' },
    { ...exam, subject: 'biology' },
    { ...exam, tasks: [] },
    { ...exam, tasks: [{ ...task, taskId: '__proto__' }] },
    { ...exam, tasks: [{ taskId: '1' }] },
    { ...exam, tasks: Array(121).fill(task) },
  ]) {
    assert.equal((await send(bad)).status, 400, JSON.stringify(bad)?.slice(0, 80));
  }
  const evil = await request('POST', '/api/task-index', {
    headers: { origin: 'https://evil.example' },
    body: JSON.stringify(exam),
  });
  assert.equal(evil.status, 403);
});

test('L15: the same answer sent while it is being graded shares the job; a changed or later one gets its own', async () => {
  const finish: (() => void)[] = [];
  const request = await start({
    grade: (params) =>
      new Promise((resolve) =>
        finish.push(() =>
          resolve({
            id: `r${finish.length}`,
            createdAt: new Date().toISOString(),
            subject: params.subject,
            totalScore: 1,
            maxScore: 6,
            confidence: 'High',
            tasks: [],
          })
        )
      ),
  });
  const image = (dataBase64: string) => [{ mimeType: 'image/png', dataBase64 }];
  const answer = {
    subject: 'math',
    questionId: '1',
    answerText: 'x = 2',
    hvpText: 'x = 2',
    answerImages: image('AAAA'),
  };
  const send = async (change = {}) =>
    (await request('POST', '/api/grade-answer', { body: JSON.stringify({ ...answer, ...change }) })).json.jobId;
  const [first, second] = await Promise.all([send(), send()]);
  assert.equal(first, second);
  assert.equal(finish.length, 1);
  const others = [await send({ answerText: 'x = 3' }), await send({ answerImages: image('BBBB') })];
  assert.equal(new Set([first, ...others]).size, 3);
  finish.forEach((f) => f());
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.notEqual(await send(), first, 'graded again on purpose');
  finish.at(-1)!();
});

/** A saved grade of one Valkolakki task. */
const savedGrade = (more: Partial<RevisionGradingResult> = {}): RevisionGradingResult => ({
  id: 'g1',
  createdAt: '2026-01-01T10:00:00.000Z',
  subject: 'math',
  source: 'valkolakki',
  examKey: 'valkolakki:matematiikka-lyhyt/kevat-2025',
  examTitle: 'Lyhyt matematiikka',
  totalScore: 2,
  maxScore: 6,
  confidence: 'High',
  tasks: [
    { taskId: '4', score: 2, maxScore: 6, status: 'completed', skills: [], whatIsCorrect: '', correctApproach: '' },
  ],
  submission: {
    answerText: 'x = 2',
    questionText: 'Ratkaise.',
    hvpText: 'x = 2, 6 p.',
    imageCount: 0,
    pageMaxScore: 6,
  },
  ...more,
});

test('T13: PUT and DELETE correction return the saved grade; bad scores are a 400, an unknown grade a 404', async () => {
  const { store } = tempStore();
  await store.saveRevision(savedGrade());
  await store.saveRevision(
    savedGrade({ id: 'two', source: 'upload', tasks: [...savedGrade().tasks, ...savedGrade().tasks] })
  );
  const request = await start({ store });
  const put = (body: unknown, id = 'g1') =>
    request('PUT', `/api/revisions/${id}/correction`, { body: JSON.stringify(body) });
  for (const bad of [{}, { totalScore: '5' }, { totalScore: -1 }, { totalScore: 7 }, { totalScore: 5, note: 1 }]) {
    assert.equal((await put(bad)).status, 400, JSON.stringify(bad));
  }
  assert.equal((await put({ totalScore: 1 }, 'two')).status, 400, 'a grade of several tasks');
  assert.equal((await put({ totalScore: 1 }, 'missing')).status, 404);
  assert.equal(
    (await store.getRevisions()).some((r) => r.correction),
    false
  );

  const saved = await put({ totalScore: 5.5, note: ' Sievennys oli oikein. ' });
  assert.equal(saved.status, 200);
  assert.equal(saved.json.revision.totalScore, 2);
  assert.equal(saved.json.revision.correction.totalScore, 5.5);
  assert.equal(saved.json.revision.correction.note, 'Sievennys oli oikein.');
  const removed = await request('DELETE', '/api/revisions/g1/correction');
  assert.equal(removed.status, 200);
  assert.ok(!('correction' in removed.json.revision));
  assert.equal((await request('DELETE', '/api/revisions/missing/correction')).status, 404);
});

test('T17: regrade grades the saved answer again and replaces the grade; never without the whole answer', async () => {
  const { store } = tempStore();
  const submission = savedGrade().submission!;
  await store.saveRevision(savedGrade({ id: 'images', examKey: 'e1', submission: { ...submission, imageCount: 1 } }));
  await store.saveRevision(savedGrade({ id: 'old', examKey: 'e2', submission: undefined }));
  await store.saveRevision(savedGrade());
  const seen: GradeTypedAnswerParams[] = [];
  const request = await start({
    store,
    grade: async (params) => {
      seen.push(params);
      return savedGrade({ id: 'g2', createdAt: new Date().toISOString(), totalScore: 6 });
    },
  });
  const regrade = (id: string) => request('POST', `/api/revisions/${id}/regrade`);
  assert.equal((await regrade('missing')).status, 404);
  const images = await regrade('images');
  assert.equal(images.status, 400);
  assert.match(images.json.error, /screenshots/);
  assert.equal((await regrade('old')).status, 400);
  assert.equal(seen.length, 0, 'nothing was paid for');

  const started = await regrade('g1');
  assert.equal(started.status, 202);
  await new Promise((resolve) => setTimeout(resolve, 50));
  const status = await request('GET', `/api/grade-answer/status/${started.json.jobId}`);
  assert.equal(status.json.revision.id, 'g2');
  assert.deepEqual(
    [seen[0].mathLevel, seen[0].language, seen[0].questionId, seen[0].maxScore, seen[0].answerText, seen[0].hvpText],
    ['lyhyt', 'fi', '4', 6, 'x = 2', 'x = 2, 6 p.']
  );
  const ids = (await store.getRevisions()).map((r) => r.id);
  assert.deepEqual(ids.sort(), ['g2', 'images', 'old']);
});

test('T21: GET /api/events tells the page about every change to the grades, a sync merge included, without their data', async () => {
  const { store } = tempStore('[]');
  const syncStateFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'yo-grader-sync-state-')), 'sync.json');
  const server = http.createServer(createApp({ port: 3000, store, syncStateFile }));
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const open = (headers: Record<string, string> = {}) =>
    new Promise<http.IncomingMessage>((resolve, reject) =>
      http
        .get({ host: '127.0.0.1', port, path: '/api/events', headers: { host: 'localhost:3000', ...headers } }, resolve)
        .on('error', reject)
    );
  const stream = await open();
  assert.equal(stream.statusCode, 200);
  assert.match(String(stream.headers['content-type']), /^text\/event-stream/);
  let text = '';
  stream.setEncoding('utf8').on('data', (chunk) => (text += chunk));
  const events = () => (text.match(/^event: revisions-changed$/gm) ?? []).length;
  const until = async (count: number) => {
    for (let i = 0; i < 200 && events() < count; i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal(events(), count);
  };

  const grade = { id: 'g1', totalScore: 1, maxScore: 6, createdAt: '2026-10-01T00:00:00Z', tasks: [] } as never;
  await store.saveRevision(grade);
  await until(1);
  // What the sync service calls with the other computer's grades; null means nothing changed.
  await store.update((grades) => [...grades, { ...(grade as object), id: 'g2' } as never]);
  await until(2);
  await store.update(() => null);
  assert.equal(await store.deleteRevision('nope'), false);
  await store.deleteRevision('g1');
  await until(3);
  assert.doesNotMatch(text, /g1|g2|totalScore/);

  const other = await open({ origin: 'https://example.com' });
  assert.equal(other.statusCode, 403);
  other.destroy();
  stream.destroy();
});
