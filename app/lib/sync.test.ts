import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readSyncResponse, sortDevices } from './sync';

test('readSyncResponse: the status with safe defaults, or the error, or the HTTP status', () => {
  const ok = readSyncResponse(200, {
    success: true,
    status: { enabled: true, deviceName: 'PC', folder: 'G:\\Oma Drive\\YO Grader' },
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.status.folder, 'G:\\Oma Drive\\YO Grader');
    assert.deepEqual(ok.status.devices, []);
    assert.deepEqual(ok.status.candidates, []);
  }
  assert.deepEqual(readSyncResponse(400, { success: false, error: 'Folder not found: X' }), {
    ok: false,
    error: 'Folder not found: X',
  });
  assert.deepEqual(readSyncResponse(500, null), { ok: false, error: 'HTTP 500' });
});

test('sortDevices: this computer first, then the most recently updated', () => {
  const devices = [
    { name: 'A', updatedAt: '2026-01-01T00:00:00Z', revisionCount: 1, current: false },
    { name: 'ME', updatedAt: '2026-01-01T00:00:00Z', revisionCount: 2, current: true },
    { name: 'B', updatedAt: '2026-01-03T00:00:00Z', revisionCount: 3, current: false },
  ];
  assert.deepEqual(
    sortDevices({ enabled: true, deviceName: 'ME', devices, candidates: [] }).map((d) => d.name),
    ['ME', 'B', 'A']
  );
});
