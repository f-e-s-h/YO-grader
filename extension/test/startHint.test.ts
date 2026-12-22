/**
 * Node tests for X4 (startHint.ts): which start step the "server not responding" texts show, and that the background
 * worker remembers `installKind` from `GET /api/health`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { build } from 'esbuild';
import { asInstallKind, lastInstallKind, rememberInstallKind, startCommand } from '../src/startHint';

const here = path.dirname(fileURLToPath(import.meta.url));

/** A fake `chrome.storage` area that keeps its items in `store`. */
const area = (store: Record<string, unknown>) => ({
  async get(keys: string | Record<string, unknown>) {
    return typeof keys === 'string' ? (keys in store ? { [keys]: store[keys] } : {}) : { ...keys, ...store };
  },
  async set(items: Record<string, unknown>) {
    Object.assign(store, items);
  },
});

test('X4: startCommand gives the step for this install, or both while it is unknown', () => {
  assert.equal(startCommand('portable', 'fi'), 'Start YO Grader.bat');
  assert.equal(startCommand('source', 'en'), 'npm run dev');
  assert.equal(startCommand(null, 'fi'), 'Start YO Grader.bat tai npm run dev');
  assert.equal(startCommand(null, 'en'), 'Start YO Grader.bat or npm run dev');
});

test('X4: only the two known install kinds count', () => {
  assert.equal(asInstallKind('portable'), 'portable');
  assert.equal(asInstallKind('source'), 'source');
  for (const other of [undefined, null, '', 'docker', 1, {}]) assert.equal(asInstallKind(other), null);
});

test('X4: the last health answer is remembered; storage that fails means unknown, not an error', async () => {
  const g = globalThis as any;
  const store: Record<string, unknown> = {};
  g.chrome = { storage: { local: area(store) } };
  try {
    assert.equal(await lastInstallKind(), null, 'nothing seen yet');
    await rememberInstallKind({ status: 'ok', installKind: 'portable' });
    assert.equal(await lastInstallKind(), 'portable');
    // Not YO Grader's answer (another program on the port), or none at all: keep what we know.
    await rememberInstallKind({ error: 'nope' } as any);
    await rememberInstallKind(null);
    assert.equal(await lastInstallKind(), 'portable');
    await rememberInstallKind({ status: 'ok', installKind: 'source' });
    assert.equal(await lastInstallKind(), 'source');
    // A server from before 0.4.0 doesn't say.
    await rememberInstallKind({ status: 'ok' });
    assert.equal(await lastInstallKind(), null);

    const fail = async () => {
      throw new Error('storage is gone');
    };
    g.chrome = { storage: { local: { get: fail, set: fail } } };
    await rememberInstallKind({ status: 'ok', installKind: 'portable' });
    assert.equal(await lastInstallKind(), null);
  } finally {
    delete g.chrome;
  }
});

test('X4: the background worker stores installKind when it asks /api/health', async () => {
  const bundled = await build({
    entryPoints: [path.join(here, '../src/background.ts')],
    bundle: true,
    format: 'iife',
    write: false,
    target: 'chrome110',
  });
  const local: Record<string, unknown> = {};
  const asked: string[] = [];
  let stored = () => {};
  const done = new Promise<void>((resolve) => (stored = resolve));
  const localArea = area(local);
  vm.runInNewContext(bundled.outputFiles[0].text, {
    URL,
    AbortSignal,
    fetch: async (url: string) => {
      asked.push(url);
      return { ok: true, status: 200, json: async () => ({ status: 'ok', version: '0.4.0', installKind: 'portable' }) };
    },
    chrome: {
      runtime: { getManifest: () => ({ version: '0.4.0' }), reload() {}, onMessage: { addListener() {} } },
      storage: {
        sync: area({}),
        local: {
          get: localArea.get,
          async set(items: Record<string, unknown>) {
            await localArea.set(items);
            if ('selfUpdate' in items) stored(); // the check's last step
          },
        },
      },
    },
  });
  await done;
  assert.deepEqual(asked, ['http://localhost:3000/api/health']);
  assert.equal(local.installKind, 'portable');
});
