/** T11: the release version after a merge (tools/next-version.mjs). */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { latestTag, nextVersion, releaseFor, shipsChanges } from './next-version.mjs';

test('the first release of a minor version is package.json as it is', () => {
  assert.equal(nextVersion('0.4.0', ['v0.2.0', 'v0.2.1', 'v0.3.0']), '0.4.0');
  assert.equal(nextVersion('1.0.0', []), '1.0.0');
});

test('every later merge is the next patch, numerically', () => {
  assert.equal(nextVersion('0.4.0', ['v0.3.0', 'v0.4.0']), '0.4.1');
  assert.equal(nextVersion('0.4.0', ['v0.4.0', 'v0.4.1', 'v0.4.9', 'v0.4.10', 'v0.5.0-beta']), '0.4.11');
  // A minor bump starts again at .0, whatever the old patches were.
  assert.equal(nextVersion('0.5.0', ['v0.4.0', 'v0.4.17']), '0.5.0');
  // A patch set by hand in package.json is never gone back below.
  assert.equal(nextVersion('0.4.5', ['v0.4.0', 'v0.4.1']), '0.4.5');
  assert.throws(() => nextVersion('0.4', []), /MAJOR\.MINOR\.PATCH/);
});

test('latestTag is the highest version tag', () => {
  assert.equal(latestTag(['v0.2.0', 'v0.10.0', 'v0.9.9', 'nightly', '0.11.0']), 'v0.10.0');
  assert.equal(latestTag(['v0.4.9', 'v0.4.10']), 'v0.4.10');
  assert.equal(latestTag([]), undefined);
});

test('only changes that reach the portable build make a release', () => {
  assert.equal(shipsChanges(['server/app.ts']), true);
  assert.equal(shipsChanges(['prompts/subjects/math.md']), true, 'prompt texts ship');
  assert.equal(shipsChanges(['extension/src/content.ts']), true);
  assert.equal(shipsChanges(['package-lock.json']), true);
  assert.equal(shipsChanges(['tools/build-portable.mjs']), true);
  for (const file of [
    'README.md',
    'docs/plan/IMPROVEMENTS.md',
    'server/README.md',
    'app/CLAUDE.md',
    'shared/contract/CHANGELOG.md',
    'server/update/service.test.ts',
    'shared/domain/__snapshots__/skills.txt',
    'shared/domain/__fixtures__/sample-revisions.json',
    'extension/test/fixtures/chemistry.html',
    'prompts/eval/cases/math-1.json',
    '.github/workflows/ci.yml',
    'tools/check-lane.mjs',
  ]) {
    assert.equal(shipsChanges([file]), false, file);
  }
  assert.equal(shipsChanges([]), false);
});

test('two quick merges released in the wrong order: the older one is skipped, the next one has everything', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'yo-release-'));
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: root, stdio: 'pipe' });
  const merge = (file: string) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), file);
    git('add', '.');
    git('commit', '-q', '--no-gpg-sign', '-m', file);
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  };
  try {
    git('init', '-q');
    writeFileSync(path.join(root, 'package.json'), '{"version":"0.5.0"}');
    merge('server/app.ts');
    assert.deepEqual(releaseFor(root), { version: '0.5.0' }, 'the first release');
    git('tag', 'v0.5.0');

    const older = merge('docs/plan.md');
    const newer = merge('app/Appearance.tsx');
    // The newer merge gets to the release job first.
    assert.deepEqual(releaseFor(root), { version: '0.5.1' });
    git('tag', 'v0.5.1');
    git('checkout', '-q', older);
    assert.match(releaseFor(root).skip ?? '', /already in v0\.5\.1/);
    assert.deepEqual(releaseFor(root, { force: true }), { version: '0.5.2' });
    git('checkout', '-q', newer);
    assert.match(releaseFor(root).skip ?? '', /already in v0\.5\.1/, 'running the same release again');

    // What really happened: the older commit went out as 0.5.2. The next merge, even docs only, repairs it.
    git('tag', 'v0.5.2', older);
    merge('docs/more.md');
    assert.deepEqual(releaseFor(root), { version: '0.5.3' });
    git('tag', 'v0.5.3');
    merge('docs/again.md');
    assert.match(releaseFor(root).skip ?? '', /Nothing that ships changed since v0\.5\.3/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
