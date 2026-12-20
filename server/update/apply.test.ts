/** T11: applyStaged and rollback on fake installs. The student's .env and grades are never touched. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { applyStaged, renameWithRetry, rollback, syncDir } from './apply';
import { readJson, readState, updatePaths } from './layout';
import { stageZip } from './unpack';
import { exists, makeInstall, readTree, releaseFiles, tempDir, writeTree, zip } from './testkit';

function stage(root: string, version: string, files = releaseFiles(version), includeRuntime = false) {
  stageZip(zip(files), { root, version, kind: 'fix', appliesOnStart: true, from: '0.4.1', includeRuntime });
}

function assertStudentDataKept(root: string) {
  assert.equal(readTree(root, 'app/.env'), 'DEEPSEEK_API_KEY="sk-student-secret"\n');
  assert.equal(readTree(root, 'app/data/revisions.json'), '[{"id":"keep-me"}]');
  assert.equal(readTree(root, 'Start YO Grader.bat'), '@echo off');
}

test('applyStaged installs the update, keeps the old version for rollback and records the update', async () => {
  const root = makeInstall('0.4.1', { 'extension/old-only.js': 'gone after update' });
  stage(root, '0.4.2');
  const result = await applyStaged(root);
  assert.deepEqual(result, { ok: true, from: '0.4.1', to: '0.4.2' });

  assert.equal(readTree(root, 'app/server.cjs'), '// server 0.4.2');
  assert.equal(readTree(root, 'app/dist/index.html'), '<html>0.4.2</html>');
  assert.equal(readTree(root, 'app/prompts/common.md'), 'prompt 0.4.2');
  assert.equal(JSON.parse(readTree(root, 'extension/manifest.json')).version, '0.4.2');
  assert.equal(exists(root, 'extension/old-only.js'), false);
  assert.equal(readTree(root, 'runtime/node.exe'), 'node 22.12.0');
  assertStudentDataKept(root);

  const paths = updatePaths(root);
  assert.equal(readTree(paths.previous, 'app/server.cjs'), '// server 0.4.1');
  assert.equal(readTree(paths.previous, 'extension/old-only.js'), 'gone after update');
  assert.deepEqual(readJson(paths.previousInfo), { version: '0.4.1' });
  assert.equal(fs.existsSync(paths.staged), false);
  assert.equal(fs.existsSync(paths.stagedInfo), false);
  const state = readState(paths);
  assert.deepEqual(state.justUpdated, { from: '0.4.1', to: '0.4.2' });
  assert.deepEqual(state.firstBoot, { version: '0.4.2', from: '0.4.1' });
});

test('rollback puts the previous version back and marks the bad one', async () => {
  const root = makeInstall('0.4.1');
  stage(root, '0.4.2');
  await applyStaged(root);
  const result = await rollback(root, { now: () => new Date('2026-12-20T12:00:00Z') });
  assert.deepEqual(result, { ok: true, from: '0.4.2', to: '0.4.1' });

  assert.equal(readTree(root, 'app/server.cjs'), '// server 0.4.1');
  assert.equal(readTree(root, 'app/dist/index.html'), '<html>0.4.1</html>');
  assert.equal(JSON.parse(readTree(root, 'extension/manifest.json')).version, '0.4.1');
  assertStudentDataKept(root);

  const paths = updatePaths(root);
  assert.equal(fs.existsSync(paths.previous), false);
  assert.equal(fs.existsSync(paths.previousInfo), false);
  const state = readState(paths);
  assert.deepEqual(state.badVersions, ['0.4.2']);
  assert.deepEqual(state.rolledBack, { from: '0.4.2', to: '0.4.1', at: '2026-12-20T12:00:00.000Z' });
  assert.equal(state.firstBoot, undefined);
  assert.equal(state.justUpdated, undefined);

  assert.deepEqual(await rollback(root), { ok: false, error: 'There is no previous version to go back to.' });
});

test('a failure halfway through undoes everything, so the old version starts', async () => {
  const root = makeInstall('0.4.1');
  stage(root, '0.4.2');
  let calls = 0;
  const result = await applyStaged(root, {
    rename: async (from, to) => {
      // install.json goes last, so every other unit (the extension too) was already swapped and must be undone.
      if (from.endsWith('install.json') && from.includes('staged')) {
        throw Object.assign(new Error('busy'), { code: 'EBUSY' });
      }
      calls++;
      fs.renameSync(from, to);
    },
  });
  assert.equal(result.ok, false);
  assert.match(result.error ?? '', /busy/);
  assert.ok(calls > 0);

  for (const [rel, content] of Object.entries(releaseFiles('0.4.1'))) assert.equal(readTree(root, rel), content, rel);
  assertStudentDataKept(root);
  const paths = updatePaths(root);
  assert.equal(fs.existsSync(paths.stagedInfo), false, 'a broken staged update is dropped and downloaded again');
  assert.equal(fs.existsSync(paths.previousInfo), false);
  assert.equal(readState(paths).firstBoot, undefined);
});

test('a new Node.js replaces runtime/node.exe, and rollback restores the old one', async () => {
  const root = makeInstall('0.4.1');
  stage(root, '0.4.2', { ...releaseFiles('0.4.2'), 'runtime/node.exe': 'node 24.1.0', 'runtime/LICENSE': 'MIT' }, true);
  assert.equal((await applyStaged(root)).ok, true);
  assert.equal(readTree(root, 'runtime/node.exe'), 'node 24.1.0');
  assert.equal(readTree(updatePaths(root).previous, 'runtime/node.exe'), 'node 22.12.0');
  assert.equal((await rollback(root)).ok, true);
  assert.equal(readTree(root, 'runtime/node.exe'), 'node 22.12.0');
});

test('applyStaged without a staged update does nothing', async () => {
  const root = makeInstall('0.4.1');
  assert.deepEqual(await applyStaged(root), { ok: false, error: 'No update is staged.' });
  assert.equal(readTree(root, 'app/server.cjs'), '// server 0.4.1');
});

test('renameWithRetry retries busy files and gives up on other errors', async () => {
  const dir = tempDir();
  writeTree(dir, { 'a.txt': 'a' });
  await renameWithRetry(`${dir}/a.txt`, `${dir}/b.txt`, 3, 1);
  assert.equal(readTree(dir, 'b.txt'), 'a');
  await assert.rejects(renameWithRetry(`${dir}/missing.txt`, `${dir}/c.txt`, 3, 1), { code: 'ENOENT' });
});

test('syncDir makes the target match, file by file', () => {
  const src = tempDir();
  const dest = tempDir();
  writeTree(src, { 'a.js': 'new a', 'sub/b.js': 'new b', 'x/y.js': 'file' });
  writeTree(dest, { 'a.js': 'old a', 'stale.js': 'remove me', 'sub/old.js': 'remove me', x: 'was a file' });
  fs.rmSync(`${dest}/x`, { force: true });
  writeTree(dest, { x: 'was a file' });
  syncDir(src, dest);
  assert.equal(readTree(dest, 'a.js'), 'new a');
  assert.equal(readTree(dest, 'sub/b.js'), 'new b');
  assert.equal(readTree(dest, 'x/y.js'), 'file');
  assert.equal(exists(dest, 'stale.js'), false);
  assert.equal(exists(dest, 'sub/old.js'), false);
});
