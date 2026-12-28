import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createApp } from '../app';
import { PINNED_EXTENSION_ID } from '../security';
import { createRevisionStore } from '../storage';
import { checkDeepSeekKey, type Fetch } from '../providers/deepseekBalance';
import type { ApiKeysOptions } from './apiKeys';

const SECRET = 'sk-secret0123456789';
const APP = 'http://localhost:3000';
const SAVE = '/api/settings/api-keys';
const CHECK = '/api/health/check-keys';
const servers: http.Server[] = [];
after(() => servers.forEach((s) => s.close()));

const reply = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status });
const balance = (is_available: boolean, ...infos: [string, string][]) =>
  reply(200, { is_available, balance_infos: infos.map(([currency, total_balance]) => ({ currency, total_balance })) });

async function start(options: ApiKeysOptions & { env?: NodeJS.ProcessEnv } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yo-grader-keys-'));
  const envFile = path.join(dir, '.env');
  fs.writeFileSync(envFile, '# mine\nDEEPSEEK_API_KEY=""\nUPDATE_CHECK="off"\n');
  const { env = {}, ...apiKeys } = options;
  const app = createApp({
    port: 3000,
    store: createRevisionStore(path.join(dir, 'revisions.json')),
    syncStateFile: path.join(dir, 'sync.json'),
    env,
    apiKeys: { envFile, ...apiKeys },
  });
  const server = http.createServer(app);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const request = (method: string, urlPath: string, body: string, origin: string | null = APP) =>
    new Promise<{ status: number; raw: string; json: any }>((resolve, reject) => {
      const headers = {
        host: 'localhost:3000',
        'content-type': 'application/json',
        ...(origin === null ? {} : { origin }),
      };
      const req = http.request({ host: '127.0.0.1', port, method, path: urlPath, headers }, (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () =>
          resolve({ status: res.statusCode!, raw, json: raw.startsWith('{') ? JSON.parse(raw) : null })
        );
      });
      req.on('error', reject);
      req.end(body);
    });
  return { env, envFile, request, text: () => fs.readFileSync(envFile, 'utf8') };
}

/** Everything written to the console while `step` runs. */
async function logged(step: () => Promise<void>): Promise<string> {
  const lines: string[] = [];
  const real = { log: console.log, error: console.error, warn: console.warn };
  const { inspect } = await import('node:util');
  const keep = (...args: unknown[]) =>
    void lines.push(args.map((a) => (typeof a === 'string' ? a : inspect(a))).join(' '));
  Object.assign(console, { log: keep, error: keep, warn: keep });
  try {
    await step();
  } finally {
    Object.assign(console, real);
  }
  return lines.join('\n');
}

test('T12: saving, testing and removing a key works without a restart and never shows the key', async () => {
  const sent: (string | null)[] = [];
  const fetch: Fetch = async (url, init) => {
    sent.push(`${url} ${new Headers(init?.headers).get('authorization')}`);
    return balance(true, ['USD', '5.32']);
  };
  const { env, request, text } = await start({ fetch });
  const replies: string[] = [];
  const log = await logged(async () => {
    const none = await request('POST', CHECK, '{}');
    assert.deepEqual(none.json, { success: true, keys: [{ provider: 'DeepSeek', set: false }] });
    assert.equal(sent.length, 0, 'nothing to test');

    const saved = await request('PUT', SAVE, JSON.stringify({ deepseek: `  ${SECRET}\n` }));
    assert.deepEqual(saved.json, { success: true, keys: [{ provider: 'DeepSeek', set: true }] });
    assert.equal(env.DEEPSEEK_API_KEY, SECRET);
    assert.equal(text(), `# mine\nDEEPSEEK_API_KEY="${SECRET}"\nUPDATE_CHECK="off"\n`);

    const checked = await request('POST', CHECK, '{}');
    assert.deepEqual(checked.json.keys, [
      { provider: 'DeepSeek', set: true, result: 'ok', balance: { amount: 5.32, currency: 'USD' } },
    ]);
    assert.deepEqual(sent, [`https://api.deepseek.com/user/balance Bearer ${SECRET}`]);

    const same = await request('PUT', SAVE, '{}');
    assert.equal(same.json.keys[0].set, true, 'a missing field changes nothing');

    const removed = await request('PUT', SAVE, JSON.stringify({ deepseek: '' }));
    assert.equal(removed.json.keys[0].set, false);
    assert.ok(!env.DEEPSEEK_API_KEY);
    assert.equal(text(), '# mine\nDEEPSEEK_API_KEY=""\nUPDATE_CHECK="off"\n');
    replies.push(none.raw, saved.raw, checked.raw, same.raw, removed.raw);
  });
  assert.ok(!(replies.join() + log).includes(SECRET));
});

test('T12: only the app itself may save or test a key', async () => {
  const { env, request, text } = await start({
    fetch: async () => assert.fail('must not be called'),
  });
  const before = text();
  const others = [
    null,
    'null',
    'https://evil.example',
    `chrome-extension://${PINNED_EXTENSION_ID}`,
    'http://localhost:3001',
  ];
  for (const origin of others) {
    assert.equal((await request('PUT', SAVE, JSON.stringify({ deepseek: SECRET }), origin)).status, 403, `${origin}`);
    assert.equal((await request('POST', CHECK, '{}', origin)).status, 403, `${origin}`);
  }
  assert.equal(text(), before);
  assert.ok(!env.DEEPSEEK_API_KEY);
  assert.equal((await request('PUT', SAVE, '{}', 'http://127.0.0.1:3000')).status, 200);
});

test('T12: a bad key or body is a 400, changes nothing and is not repeated in the reply or the log', async () => {
  const { request, text } = await start();
  const before = text();
  const log = await logged(async () => {
    const bodies = [
      JSON.stringify({ deepseek: `${SECRET}\nEXTENSION_ID=*` }),
      JSON.stringify({ deepseek: `"${SECRET}"` }),
      JSON.stringify({ deepseek: [SECRET] }),
      `{"deepseek": ${SECRET}`,
      `{"deepseek": "${SECRET}`,
    ];
    for (const body of bodies) {
      for (const urlPath of [SAVE, SAVE.toUpperCase()]) {
        const res = await request('PUT', urlPath, body);
        assert.equal(res.status, 400, body);
        assert.ok(!/secret0/.test(res.raw), res.raw);
      }
    }
  });
  assert.ok(!/secret0/.test(log), log);
  assert.equal(text(), before);
});

test('T12: when .env cannot be written, the key is not used either', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yo-grader-keys-ro-'));
  const { env, request } = await start({ envFile: path.join(dir, 'missing', '.env') });
  let res: any;
  const log = await logged(async () => {
    res = await request('PUT', SAVE, JSON.stringify({ deepseek: SECRET }));
  });
  assert.equal(res.status, 500);
  assert.ok(!env.DEEPSEEK_API_KEY);
  assert.ok(!(res.raw + log).includes(SECRET));
});

test("T12: a key from the computer's own settings is reported, since it wins again after a restart", async () => {
  const { request } = await start({ fromEnvironment: true, env: { DEEPSEEK_API_KEY: 'sk-os' } });
  const res = await request('PUT', SAVE, JSON.stringify({ deepseek: SECRET }));
  assert.deepEqual(res.json.keys, [{ provider: 'DeepSeek', set: true, fromEnvironment: true }]);
});

test('T12: what DeepSeek answers becomes one of four results', async () => {
  const check = (fetch: Fetch, timeoutMs?: number) => checkDeepSeekKey(SECRET, fetch, timeoutMs);
  const quoted = { error: { message: 'Authentication Fails, Your api key: ****6789 is invalid' } };
  assert.deepEqual(await check(async () => reply(401, quoted)), { result: 'invalid' });
  assert.deepEqual(await check(async () => reply(402, {})), { result: 'no_balance' });
  assert.deepEqual(await check(async () => reply(503, {})), { result: 'unreachable' });
  assert.deepEqual(await check(async () => new Response('<html>school network login</html>')), {
    result: 'unreachable',
  });
  assert.deepEqual(await check(async () => reply(200, {})), { result: 'unreachable' });
  assert.deepEqual(await check(async () => Promise.reject(new TypeError('fetch failed'))), { result: 'unreachable' });
  assert.deepEqual(await check(async () => balance(false, ['USD', '0.00'])), {
    result: 'no_balance',
    balance: { amount: 0, currency: 'USD' },
  });
  assert.deepEqual((await check(async () => balance(true, ['CNY', '0.00'], ['USD', '3.10']))).balance, {
    amount: 3.1,
    currency: 'USD',
  });
  assert.deepEqual(await check(async () => reply(200, { is_available: true })), { result: 'ok' });
  const hangs: Fetch = (_url, init) =>
    new Promise((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason)));
  assert.deepEqual(await check(hangs, 20), { result: 'unreachable' });
  assert.deepEqual(await checkDeepSeekKey('two words', async () => assert.fail('must not be sent')), {
    result: 'invalid',
  });
});
