/**
 * A tiny file snapshot helper for node:test. The first run writes the snapshot; later runs compare
 * against it byte for byte. To accept an intended change, rerun with UPDATE_SNAPSHOTS=1 and list the
 * change in your PR. In CI (CI=true) a missing snapshot is an error instead of being written.
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export function matchSnapshot(file: string, actual: string): void {
  const name = path.relative(process.cwd(), file);
  if (process.env.UPDATE_SNAPSHOTS === '1' || (!existsSync(file) && !process.env.CI)) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, actual, 'utf8');
    return;
  }
  assert.ok(existsSync(file), `Snapshot ${name} is missing. Run the tests locally to create it, and commit it.`);
  assert.equal(
    actual,
    readFileSync(file, 'utf8'),
    `Snapshot ${name} changed. If the change is intended, rerun with UPDATE_SNAPSHOTS=1 and list it in your PR.`
  );
}
