import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { UpdateStatus } from '@contract/types';
import { bannerFor, isBusy, readUpdateResponse, shortNotes, waitForVersion } from './update';

const base: UpdateStatus = {
  current: '0.4.1',
  installKind: 'portable',
  state: 'idle',
  autoInstallFixes: true,
  checkEnabled: true,
};
const latest = (version: string, kind: 'fix' | 'feature') => ({
  version,
  kind,
  notes: 'Fixed scoring',
  url: `https://github.com/f-e-s-h/yo-grader/releases/tag/v${version}`,
});

test('readUpdateResponse: the status with safe defaults, the error, or the HTTP status', () => {
  const ok = readUpdateResponse(200, { success: true, status: { current: '0.4.1', installKind: 'portable' } });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.status.state, 'idle');
    assert.equal(ok.status.autoInstallFixes, true);
    assert.equal(ok.status.checkEnabled, false);
    assert.equal(ok.restarting, false);
  }
  const restarting = readUpdateResponse(200, { success: true, status: base, restarting: true });
  assert.equal(restarting.ok && restarting.restarting, true);
  assert.deepEqual(readUpdateResponse(409, { success: false, error: 'Wait until the grading finishes.' }), {
    ok: false,
    error: 'Wait until the grading finishes.',
    httpStatus: 409,
  });
  assert.deepEqual(readUpdateResponse(404, null), { ok: false, error: 'HTTP 404', httpStatus: 404 });
});

test('bannerFor: nothing for a git checkout, no status or nothing newer', () => {
  assert.deepEqual(bannerFor(null), { kind: 'none' });
  assert.deepEqual(bannerFor(base), { kind: 'none' });
  assert.deepEqual(bannerFor({ ...base, installKind: 'source', latest: latest('0.5.0', 'feature') }), { kind: 'none' });
});

test('bannerFor: a feature update offers the button; a dismissed one stays hidden this session', () => {
  const status = { ...base, latest: latest('0.5.0', 'feature') };
  assert.deepEqual(bannerFor(status), {
    kind: 'available',
    version: '0.5.0',
    updateKind: 'feature',
    notes: 'Fixed scoring',
    url: 'https://github.com/f-e-s-h/yo-grader/releases/tag/v0.5.0',
  });
  assert.deepEqual(bannerFor(status, new Set(['0.5.0'])), { kind: 'none' });
});

test('bannerFor: a staged fix installs at the next start; with auto-install off it waits for the button', () => {
  const fix = latest('0.4.2', 'fix');
  const ready = bannerFor({
    ...base,
    state: 'staged',
    latest: fix,
    staged: { version: '0.4.2', kind: 'fix', appliesOnStart: true },
  });
  assert.equal(ready.kind, 'fixReady');
  const waiting = bannerFor({
    ...base,
    state: 'staged',
    autoInstallFixes: false,
    latest: fix,
    staged: { version: '0.4.2', kind: 'fix', appliesOnStart: false },
  });
  assert.equal(waiting.kind, 'available');
  // Still downloading: the button downloads first.
  assert.equal(bannerFor({ ...base, state: 'downloading', latest: fix }).kind, 'available');
});

test('bannerFor: "went back" comes first, then "updated"', () => {
  const both = {
    ...base,
    justUpdated: { from: '0.4.0', to: '0.4.1' },
    rolledBack: { from: '0.4.2', to: '0.4.1', at: '2026-12-20T10:00:00Z' },
    latest: latest('0.5.0', 'feature'),
  };
  assert.deepEqual(bannerFor(both), { kind: 'rolledBack', from: '0.4.2', to: '0.4.1' });
  assert.equal((bannerFor({ ...both, rolledBack: undefined }) as { url?: string }).url, undefined);
  const updated = bannerFor({
    ...both,
    rolledBack: undefined,
    latest: undefined,
    releasesUrl: 'https://github.com/f-e-s-h/yo-grader/releases',
  });
  assert.deepEqual(updated, {
    kind: 'justUpdated',
    from: '0.4.0',
    to: '0.4.1',
    url: 'https://github.com/f-e-s-h/yo-grader/releases/tag/v0.4.1',
  });
});

test('isBusy while checking or downloading', () => {
  assert.equal(isBusy({ ...base, state: 'checking' }), true);
  assert.equal(isBusy({ ...base, state: 'downloading' }), true);
  assert.equal(isBusy({ ...base, state: 'staged' }), false);
  assert.equal(isBusy(null), false);
});

test('waitForVersion: true once health reports the target, false after the timeout', async () => {
  let clock = 0;
  const answers = [null, '0.4.1', '0.4.2'];
  const ok = await waitForVersion('0.4.2', {
    getVersion: async () => answers.shift() ?? null,
    sleep: async (ms) => void (clock += ms),
    now: () => clock,
  });
  assert.equal(ok, true);
  assert.equal(clock, 3000);

  clock = 0;
  const failed = await waitForVersion('0.4.2', {
    timeoutMs: 5000,
    getVersion: async () => {
      throw new Error('server restarting');
    },
    sleep: async (ms) => void (clock += ms),
    now: () => clock,
  });
  assert.equal(failed, false);
});

test('shortNotes: list items without bullets, headings or the changelog link', () => {
  const notes = "## What's Changed\n* Fix scoring of 4b by @x in #20\n* Faster grading\n\n**Full Changelog**: a...b";
  assert.deepEqual(shortNotes(notes), ['Fix scoring of 4b by @x in #20', 'Faster grading']);
  assert.deepEqual(shortNotes(undefined), []);
  assert.deepEqual(shortNotes('a\nb\nc\nd', 2), ['a', 'b']);
});
