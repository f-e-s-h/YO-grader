import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backupFileName, readBackupFile, readImportResponse } from './backup';

test('backupFileName uses the local date', () => {
  assert.equal(backupFileName(new Date(2026, 0, 5, 23, 59)), 'yo-grader-backup-2026-01-05.json');
});

test('readBackupFile accepts an ExportFile and names what is wrong with anything else', () => {
  const ok = readBackupFile(JSON.stringify({ version: 1, exportedAt: '2026-12-14T10:00:00Z', revisions: [] }));
  assert.equal(ok.ok, true);
  assert.deepEqual(readBackupFile('{oops'), { ok: false, error: 'not_json' });
  assert.deepEqual(readBackupFile('[1,2]'), { ok: false, error: 'not_backup' });
  assert.deepEqual(readBackupFile('null'), { ok: false, error: 'not_backup' });
  assert.deepEqual(readBackupFile('{"version":1}'), { ok: false, error: 'not_backup' });
  assert.deepEqual(readBackupFile('{"version":2,"revisions":[]}'), { ok: false, error: 'unsupported_version' });
});

test('readImportResponse: counts on success, the server message or the status on failure', () => {
  assert.deepEqual(readImportResponse(200, { success: true, added: 2, replaced: 1, kept: 3 }), {
    ok: true,
    added: 2,
    replaced: 1,
    kept: 3,
  });
  assert.deepEqual(readImportResponse(200, { success: true, added: 1 }), { ok: true, added: 1, replaced: 0, kept: 0 });
  assert.deepEqual(readImportResponse(400, { success: false, error: 'Bad file' }), { ok: false, error: 'Bad file' });
  assert.deepEqual(readImportResponse(404, null), { ok: false, error: 'HTTP 404' });
});
