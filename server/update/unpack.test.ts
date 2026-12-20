/** T11: stageZip only writes what an update may write, and rejects zips that try to leave the folder. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { isAllowedTarget, readJson, safeRelativePath, updatePaths, type StagedInfo } from './layout';
import { stageZip, UnsafeZipError } from './unpack';
import { exists, makeInstall, readTree, releaseFiles, zip } from './testkit';

const options = (root: string, extra: Partial<Parameters<typeof stageZip>[1]> = {}) => ({
  root,
  version: '0.4.2',
  kind: 'fix' as const,
  appliesOnStart: true,
  from: '0.4.1',
  includeRuntime: false,
  now: () => new Date('2026-12-20T12:00:00Z'),
  ...extra,
});

test('stages the app, prompts and extension, then writes staged.json last', () => {
  const root = makeInstall('0.4.1');
  const staged = stageZip(zip(releaseFiles('0.4.2')), options(root));
  const paths = updatePaths(root);
  assert.deepEqual(staged, {
    version: '0.4.2',
    kind: 'fix',
    appliesOnStart: true,
    from: '0.4.1',
    stagedAt: '2026-12-20T12:00:00.000Z',
  });
  assert.deepEqual(readJson<StagedInfo>(paths.stagedInfo), staged);
  assert.equal(readTree(paths.staged, 'app/server.cjs'), '// server 0.4.2');
  assert.equal(readTree(paths.staged, 'app/dist/index.html'), '<html>0.4.2</html>');
  assert.equal(readTree(paths.staged, 'extension/content.js'), '// content 0.4.2');
  // Nothing outside update/ changed yet.
  assert.equal(readTree(root, 'app/server.cjs'), '// server 0.4.1');
});

test("never stages the student's .env, grades, the .bat or (from the update zip) node.exe", () => {
  const root = makeInstall('0.4.1');
  const files = releaseFiles('0.4.2', {
    'app/.env': 'DEEPSEEK_API_KEY="attacker"',
    'app/data/revisions.json': '[]',
    'app/data/sync.json': '{}',
    'Start YO Grader.bat': 'del /s *',
    'runtime/node.exe': 'evil node',
    'update/state.json': '{}',
    'LUE MINUT - README.txt': 'readme',
  });
  stageZip(zip(files), options(root));
  const { staged } = updatePaths(root);
  for (const rel of ['app/.env', 'app/data', 'Start YO Grader.bat', 'runtime', 'update', 'LUE MINUT - README.txt']) {
    assert.equal(exists(staged, rel), false, rel);
  }
  assert.equal(readTree(root, 'app/.env'), 'DEEPSEEK_API_KEY="sk-student-secret"\n');
  assert.equal(readTree(root, 'app/data/revisions.json'), '[{"id":"keep-me"}]');
});

test('stages runtime/node.exe only from the full zip', () => {
  const root = makeInstall('0.4.1');
  stageZip(zip(releaseFiles('0.4.2', { 'runtime/node.exe': 'node 24', 'runtime/LICENSE': 'MIT' })), {
    ...options(root),
    includeRuntime: true,
  });
  assert.equal(readTree(updatePaths(root).staged, 'runtime/node.exe'), 'node 24');
});

test('a zip entry that tries to leave the folder rejects the whole zip', () => {
  for (const evil of [
    'YO Grader/../evil.txt',
    'YO Grader/app/../../evil.txt',
    'YO Grader/app/dist/../../../evil.txt',
    '/etc/evil',
    'YO Grader//abs',
    'YO Grader/C:/evil.txt',
    'YO Grader/app\\..\\..\\evil.txt',
    'Other folder/app/server.cjs',
  ]) {
    const root = makeInstall('0.4.1');
    const entries: Record<string, string> = {};
    for (const [rel, content] of Object.entries(releaseFiles('0.4.2'))) entries[`YO Grader/${rel}`] = content;
    entries[evil] = 'pwned';
    assert.throws(() => stageZip(zip(entries, { raw: true }), options(root)), UnsafeZipError, evil);
    assert.equal(fs.existsSync(updatePaths(root).stagedInfo), false);
    assert.equal(fs.existsSync(path.join(path.dirname(root), 'evil.txt')), false);
  }
});

test('a zip of another version, or without the server, stages nothing', () => {
  const root = makeInstall('0.4.1');
  assert.throws(() => stageZip(zip(releaseFiles('0.4.3')), options(root)), /version 0\.4\.3, not 0\.4\.2/);
  const { 'app/server.cjs': _server, ...noServer } = releaseFiles('0.4.2');
  assert.throws(() => stageZip(zip(noServer), options(root)), /missing app\/server\.cjs/);
  assert.throws(() => stageZip(new Uint8Array([1, 2, 3]), options(root)), /couldn't be unpacked/);
  assert.equal(fs.existsSync(updatePaths(root).stagedInfo), false);
  assert.equal(fs.existsSync(updatePaths(root).staged), false);
});

test('safeRelativePath and isAllowedTarget', () => {
  assert.equal(safeRelativePath('YO Grader/app/server.cjs'), 'app/server.cjs');
  assert.equal(safeRelativePath('YO Grader/app/dist/'), null);
  assert.equal(safeRelativePath('YO Grader/./app/x'), null);
  const allowed = (rel: string, includeRuntime = false) => isAllowedTarget(rel, { includeRuntime });
  for (const rel of [
    'app/server.cjs',
    'app/launcher.cjs',
    'app/server.cjs.LEGAL.txt',
    'app/install.json',
    'app/.env.example',
    'app/dist/assets/index-abc.js',
    'app/prompts/subjects/math.md',
    'extension/manifest.json',
  ]) {
    assert.equal(allowed(rel), true, rel);
  }
  for (const rel of [
    'app/.env',
    'app/.env.local',
    'app/data/revisions.json',
    'app/package.json',
    'app/node_modules/x.cjs',
    'Start YO Grader.bat',
    'runtime/node.exe',
    'update/staged.json',
  ]) {
    assert.equal(allowed(rel), false, rel);
  }
  assert.equal(allowed('runtime/node.exe', true), true);
  assert.equal(allowed('runtime/other.dll', true), false);
});
