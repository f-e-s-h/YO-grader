/** T11: the update service on fake installs, with a stub GitHub. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { readJson, readState, updatePaths, writeJsonAtomic, writeState, type StagedInfo } from './layout';
import { createUpdateService, UpdateError, type UpdateServiceOptions } from './service';
import { makeInstall, makeRelease, readTree, releaseFetch } from './testkit';

type Release = ReturnType<typeof makeRelease>;

function setup(
  installed: string,
  release: Release | undefined | (() => Release | undefined),
  extra: Partial<UpdateServiceOptions> = {}
) {
  const root = makeInstall(installed);
  const stub = releaseFetch(typeof release === 'function' ? release : () => release);
  const logs: string[] = [];
  const service = createUpdateService({
    appDir: path.join(root, 'app'),
    install: { kind: 'portable', version: installed, repo: 'test/yo', node: '22.12.0' },
    currentVersion: installed,
    hasLauncher: true,
    fetch: stub.fetch,
    now: () => new Date('2026-12-20T12:00:00Z'),
    log: (line) => logs.push(line),
    ...extra,
  });
  return { root, paths: updatePaths(root), service, stub, logs };
}

test('a fix is downloaded and staged to install at the next start', async () => {
  const { paths, service, stub } = setup('0.4.1', makeRelease('0.4.2'));
  const status = await service.check({ wait: true });
  assert.equal(status.state, 'staged');
  assert.deepEqual(status.latest, {
    version: '0.4.2',
    kind: 'fix',
    notes: 'Notes for 0.4.2',
    publishedAt: '2026-12-20T10:00:00.000Z',
    url: 'https://github.com/test/yo/releases/tag/v0.4.2',
  });
  assert.deepEqual(status.staged, { version: '0.4.2', kind: 'fix', appliesOnStart: true });
  assert.equal(status.lastCheckedAt, '2026-12-20T12:00:00.000Z');
  assert.equal(readTree(paths.staged, 'app/server.cjs'), '// server 0.4.2');
  assert.ok(stub.requested.some((url) => url.endsWith('YO-Grader-0.4.2-update.zip')));
  assert.ok(!stub.requested.some((url) => url.endsWith('portable.zip')), 'the small update zip, not the full one');

  // A second check finds the same version staged and downloads nothing.
  const before = stub.requested.length;
  await service.check({ wait: true });
  assert.equal(stub.requested.filter((u) => u.includes('/download/v')).length, 1);
  assert.ok(stub.requested.length > before);
});

test('a feature update waits for the button; installing marks it to apply at the restart', async () => {
  const { paths, service } = setup('0.4.1', makeRelease('0.5.0'));
  const status = await service.check({ wait: true });
  assert.equal(status.latest?.kind, 'feature');
  assert.deepEqual(status.staged, { version: '0.5.0', kind: 'feature', appliesOnStart: false });
  const after = await service.prepareInstall();
  assert.equal(after.staged?.appliesOnStart, true);
  assert.equal(readJson<StagedInfo>(paths.stagedInfo)?.appliesOnStart, true);
});

test('with "Install fixes automatically" off, a fix waits too; turning it on again marks it', async () => {
  const { paths, service } = setup('0.4.1', makeRelease('0.4.2'));
  service.setSettings({ autoInstallFixes: false });
  let status = await service.check({ wait: true });
  assert.equal(status.autoInstallFixes, false);
  assert.equal(status.staged?.appliesOnStart, false);
  status = service.setSettings({ autoInstallFixes: true });
  assert.equal(status.staged?.appliesOnStart, true);
  assert.deepEqual(readJson(paths.settings), { autoInstallFixes: true });
  assert.throws(() => service.setSettings({ autoInstallFixes: 'yes' }), UpdateError);
});

test('a version that was rolled back is never staged again; a newer one is', async () => {
  let release = makeRelease('0.4.2');
  const { paths, service, stub } = setup('0.4.1', () => release);
  writeState(paths, { badVersions: ['0.4.2'] });
  let status = await service.check({ wait: true });
  assert.equal(status.latest, undefined);
  assert.equal(status.staged, undefined);
  assert.ok(!stub.requested.some((url) => url.endsWith('.zip')));
  release = makeRelease('0.4.3');
  status = await service.check({ wait: true });
  assert.equal(status.staged?.version, '0.4.3');
});

test('a release with another Node.js downloads the full zip and stages node.exe', async () => {
  const { paths, service, stub } = setup('0.4.1', makeRelease('0.4.2', { node: '24.1.0' }));
  await service.check({ wait: true });
  assert.ok(stub.requested.some((url) => url.endsWith('YO-Grader-0.4.2-windows-x64-portable.zip')));
  assert.equal(readTree(paths.staged, 'runtime/node.exe'), 'node 24.1.0');
});

test('nothing newer: no download; an older or equal release is ignored', async () => {
  for (const version of ['0.4.1', '0.4.0', '0.3.9']) {
    const { service, stub } = setup('0.4.1', makeRelease(version));
    const status = await service.check({ wait: true });
    assert.equal(status.state, 'idle');
    assert.equal(status.latest, undefined);
    assert.ok(!stub.requested.some((url) => url.endsWith('.zip')));
  }
});

test('a failed check or download shows a plain error and stages nothing', async () => {
  const release = makeRelease('0.4.2');
  release.manifest.update.sha256 = 'b'.repeat(64);
  const { paths, service } = setup('0.4.1', release);
  const status = await service.check({ wait: true });
  assert.equal(status.state, 'error');
  assert.match(status.error ?? '', /SHA-256/);
  assert.equal(fs.existsSync(paths.stagedInfo), false);

  const offline = setup('0.4.1', undefined, {
    fetch: async () => {
      throw new TypeError('fetch failed');
    },
  });
  const offlineStatus = await offline.service.check();
  assert.equal(offlineStatus.state, 'error');
  assert.match(offlineStatus.error ?? '', /fetch failed/);
  assert.equal(offlineStatus.lastCheckedAt, '2026-12-20T12:00:00.000Z');
});

test('a git checkout never checks, downloads or writes anything', async () => {
  const root = makeInstall('0.4.1');
  const stub = releaseFetch(() => makeRelease('0.9.0'));
  const service = createUpdateService({
    appDir: path.join(root, 'app'),
    install: { kind: 'source', version: '0.4.0' },
    currentVersion: '0.4.0',
    fetch: stub.fetch,
  });
  const status = await service.check({ wait: true });
  assert.deepEqual(status, {
    current: '0.4.0',
    installKind: 'source',
    state: 'idle',
    autoInstallFixes: true,
    checkEnabled: false,
  });
  assert.deepEqual(stub.requested, []);
  assert.equal(fs.existsSync(updatePaths(root).update), false);
  await assert.rejects(service.prepareInstall(), /git pull/);
  assert.equal(service.extensionVersion(), undefined);
});

test('UPDATE_CHECK=off: no requests', async () => {
  const { service, stub } = setup('0.4.1', makeRelease('0.4.2'), { checkEnabled: false });
  const status = await service.check({ wait: true });
  assert.equal(status.checkEnabled, false);
  assert.deepEqual(stub.requested, []);
});

test('install and rollback need the launcher and something to install or go back to', async () => {
  const noLauncher = setup('0.4.1', makeRelease('0.4.2'), { hasLauncher: false });
  await noLauncher.service.check({ wait: true });
  await assert.rejects(noLauncher.service.prepareInstall(), /Start YO Grader\.bat/);

  const { paths, service } = setup('0.4.1', undefined);
  await assert.rejects(service.prepareInstall(), /No update is ready/);
  assert.throws(() => service.prepareRollback(), /no earlier version/);

  fs.mkdirSync(paths.previous, { recursive: true });
  writeJsonAtomic(paths.previousInfo, { version: '0.4.0' });
  assert.equal(service.status().previous, '0.4.0');
  service.prepareRollback();
  assert.deepEqual(readJson(paths.request), { action: 'rollback' });
});

test('justUpdated and rolledBack show until acknowledged', () => {
  const { paths, service } = setup('0.4.2', undefined);
  writeState(paths, {
    justUpdated: { from: '0.4.1', to: '0.4.2' },
    rolledBack: { from: '0.4.3', to: '0.4.2', at: '2026-12-20T11:00:00.000Z' },
    badVersions: ['0.4.3'],
  });
  const status = service.status();
  assert.deepEqual(status.justUpdated, { from: '0.4.1', to: '0.4.2' });
  assert.equal(status.rolledBack?.from, '0.4.3');
  const after = service.acknowledge();
  assert.equal(after.justUpdated, undefined);
  assert.equal(after.rolledBack, undefined);
  assert.deepEqual(readState(paths).badVersions, ['0.4.3']);
});

test('start drops an update staged before this version was installed; reads the extension version', () => {
  const { paths, service } = setup('0.4.5', undefined, { checkEnabled: false });
  writeJsonAtomic(paths.stagedInfo, { version: '0.4.3', kind: 'fix', appliesOnStart: true, from: '0.4.2' });
  fs.mkdirSync(paths.staged, { recursive: true });
  assert.equal(service.status().staged, undefined);
  service.start();
  service.stop();
  assert.equal(fs.existsSync(paths.stagedInfo), false);
  assert.equal(fs.existsSync(paths.staged), false);
  assert.equal(service.extensionVersion(), '0.4.5');
});
