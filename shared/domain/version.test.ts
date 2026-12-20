/** parseVersion, compareVersions, isNewerVersion and updateKind (T11). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareVersions, isNewerVersion, parseVersion, updateKind } from './version';

test('parseVersion reads MAJOR.MINOR.PATCH with or without a v', () => {
  assert.deepEqual(parseVersion('0.4.2'), { major: 0, minor: 4, patch: 2 });
  assert.deepEqual(parseVersion('v10.20.30'), { major: 10, minor: 20, patch: 30 });
  assert.deepEqual(parseVersion(' 1.0.0 '), { major: 1, minor: 0, patch: 0 });
  for (const bad of ['', '1.2', '1.2.3.4', '1.2.x', '1.2.3-beta', 'latest', undefined, null, 4, {}]) {
    assert.equal(parseVersion(bad), null, String(bad));
  }
});

test('compareVersions orders numerically, not as text', () => {
  assert.ok(compareVersions('0.4.10', '0.4.9') > 0);
  assert.ok(compareVersions('0.10.0', '0.9.9') > 0);
  assert.ok(compareVersions('1.0.0', '0.99.99') > 0);
  assert.equal(compareVersions('v0.4.2', '0.4.2'), 0);
  assert.ok(compareVersions('0.4.1', '0.4.2') < 0);
  const sorted = ['0.4.10', '0.4.2', '1.0.0', '0.10.1', '0.4.9'].sort(compareVersions);
  assert.deepEqual(sorted, ['0.4.2', '0.4.9', '0.4.10', '0.10.1', '1.0.0']);
});

test('an unreadable version sorts below every readable one', () => {
  assert.ok(compareVersions('dev', '0.0.1') < 0);
  assert.ok(compareVersions('0.0.1', 'dev') > 0);
  assert.equal(compareVersions('dev', 'also-dev'), 0);
});

test('isNewerVersion needs a readable, strictly newer candidate', () => {
  assert.equal(isNewerVersion('0.4.3', '0.4.2'), true);
  assert.equal(isNewerVersion('0.4.2', '0.4.2'), false);
  assert.equal(isNewerVersion('0.4.1', '0.4.2'), false);
  assert.equal(isNewerVersion('garbage', '0.4.2'), false);
  assert.equal(isNewerVersion('0.4.2', 'garbage'), true);
});

test('updateKind: patch is a fix, minor or major is a feature, older or equal is none', () => {
  assert.equal(updateKind('0.4.1', '0.4.2'), 'fix');
  assert.equal(updateKind('0.4.1', '0.4.10'), 'fix');
  assert.equal(updateKind('0.4.9', '0.5.0'), 'feature');
  assert.equal(updateKind('0.4.9', '1.0.0'), 'feature');
  assert.equal(updateKind('0.4.2', '0.4.2'), 'none');
  assert.equal(updateKind('0.5.0', '0.4.9'), 'none');
  assert.equal(updateKind('0.4.2', 'nonsense'), 'none');
  // A build without a readable version never installs anything without a click.
  assert.equal(updateKind('dev', '0.4.2'), 'feature');
});
