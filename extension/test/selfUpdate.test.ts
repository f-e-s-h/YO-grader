/** T11: the extension reloads itself once when the YO Grader folder has newer extension files. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkForUpdatedFiles,
  CHECK_INTERVAL_MS,
  decideReload,
  QUIET_MS,
  type SelfUpdateDeps,
  type SelfUpdateState,
} from '../src/selfUpdate';

function deps(overrides: Partial<SelfUpdateDeps> & { onDisk?: string; state?: SelfUpdateState } = {}) {
  let state: SelfUpdateState = overrides.state ?? {};
  const calls = { reload: 0, health: 0 };
  const d: SelfUpdateDeps = {
    running: '0.4.1',
    now: () => 1_000_000,
    fetchHealth: async () => {
      calls.health++;
      return { status: 'ok', version: '0.4.2', extensionVersion: overrides.onDisk ?? '0.4.2' };
    },
    getState: async () => state,
    setState: async (next) => void (state = next),
    reload: () => void calls.reload++,
    lastGradingAt: () => undefined,
    ...overrides,
  };
  return { d, calls, state: () => state };
}

test('decideReload', () => {
  const now = 1_000_000;
  assert.equal(decideReload({ running: '0.4.1', onDisk: '0.4.2', now }), 'reload');
  assert.equal(decideReload({ running: '0.4.1', onDisk: '0.4.1', now }), 'none');
  assert.equal(decideReload({ running: '0.4.2', onDisk: '0.4.1', now }), 'none');
  assert.equal(decideReload({ running: '0.4.1', now }), 'none');
  assert.equal(decideReload({ running: '0.4.1', onDisk: '0.4.2', reloadedFor: '0.4.2', now }), 'stuck');
  assert.equal(decideReload({ running: '0.4.1', onDisk: '0.4.3', reloadedFor: '0.4.2', now }), 'reload');
  assert.equal(decideReload({ running: '0.4.1', onDisk: '0.4.2', lastGradingAt: now - 1000, now }), 'wait');
  assert.equal(decideReload({ running: '0.4.1', onDisk: '0.4.2', lastGradingAt: now - QUIET_MS, now }), 'reload');
});

test('newer files on disk: reloads exactly once, then reports being stuck', async () => {
  const { d, calls, state } = deps();
  assert.equal(await checkForUpdatedFiles(d), 'reload');
  assert.equal(calls.reload, 1);
  assert.deepEqual(state(), { lastCheckAt: 1_000_000, reloadedFor: '0.4.2' });

  // Within the interval nothing is asked.
  assert.equal(await checkForUpdatedFiles(d), 'skipped');
  // Later, still running 0.4.1 (loaded from another folder): no second reload.
  const later = { ...d, now: () => 1_000_000 + CHECK_INTERVAL_MS };
  assert.equal(await checkForUpdatedFiles(later), 'stuck');
  assert.equal(calls.reload, 1);
  assert.deepEqual(state().stuck, { running: '0.4.1', onDisk: '0.4.2' });
});

test('waits while grading, and asks again at the next chance', async () => {
  const { d, calls, state } = deps({ lastGradingAt: () => 1_000_000 - 5000 });
  assert.equal(await checkForUpdatedFiles(d), 'wait');
  assert.equal(calls.reload, 0);
  assert.equal(state().lastCheckAt, undefined);
  assert.equal(await checkForUpdatedFiles({ ...d, lastGradingAt: () => undefined }), 'reload');
  assert.equal(calls.reload, 1);
});

test('up to date, an older server or no server: nothing happens', async () => {
  for (const onDisk of ['0.4.1', '0.4.0']) {
    const { d, calls, state } = deps({ onDisk, state: { stuck: { running: '0.4.0', onDisk: '0.4.1' } } });
    assert.equal(await checkForUpdatedFiles(d), 'none');
    assert.equal(calls.reload, 0);
    assert.equal(state().stuck, undefined);
  }
  const old = deps({ fetchHealth: async () => ({ status: 'ok', version: '0.3.0' }) });
  assert.equal(await checkForUpdatedFiles(old.d), 'none');
  const down = deps({
    fetchHealth: async () => {
      throw new TypeError('Failed to fetch');
    },
  });
  assert.equal(await checkForUpdatedFiles(down.d), 'none');
  assert.equal(down.calls.reload, 0);
});
