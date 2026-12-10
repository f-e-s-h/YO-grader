import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createApp, type AppOptions } from './app';
import { createRevisionStore } from './storage';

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
  const app = createApp({ port: 3000, store: tempStore().store, ...options });
  const server = http.createServer(app);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return (
    method: string,
    urlPath: string,
    { headers = {}, body }: { headers?: Record<string, string>; body?: string } = {}
  ) =>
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
          res.on('end', () => {
            let json: any = null;
            try {
              json = JSON.parse(data);
            } catch {
              json = data;
            }
            resolve({ status: res.statusCode!, json });
          });
        }
      );
      req.on('error', reject);
      if (body !== undefined) req.write(body);
      req.end();
    });
}

test('health answers with the same shape', async () => {
  const request = await start();
  const res = await request('GET', '/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.json.status, 'ok');
  assert.ok(res.json.timestamp);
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

test('L6b: without EXTENSION_ID any extension origin is allowed; other websites are not', async () => {
  const request = await start();
  const origin = (o: string) => request('GET', '/api/health', { headers: { origin: o } });
  assert.equal((await origin('chrome-extension://abcdefghijklmnop')).status, 200);
  assert.equal((await origin('http://localhost:3000')).status, 200);
  assert.equal((await origin('http://127.0.0.1:3000')).status, 200);
  assert.equal((await origin('https://evil.example')).status, 403);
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
