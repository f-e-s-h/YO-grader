import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readBugReportResponse } from './bugReport';

test('readBugReportResponse: the saved text and file, or the error, or the status', () => {
  assert.deepEqual(readBugReportResponse(200, { success: true, reportText: 'R', file: 'data/bug-reports.txt' }), {
    ok: true,
    reportText: 'R',
    file: 'data/bug-reports.txt',
  });
  assert.deepEqual(readBugReportResponse(400, { success: false, error: 'Write what went wrong (note).' }), {
    ok: false,
    error: 'Write what went wrong (note).',
  });
  assert.deepEqual(readBugReportResponse(502, null), { ok: false, error: 'HTTP 502' });
  assert.deepEqual(readBugReportResponse(200, { success: true }), { ok: false, error: 'HTTP 200' });
});
