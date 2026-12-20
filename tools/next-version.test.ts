/** T11: the release version after a merge (tools/next-version.mjs). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { latestTag, nextVersion, shipsChanges } from './next-version.mjs';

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
