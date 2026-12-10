import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { RevisionGradingResult } from '@contract/types';
import { createRevisionStore, RevisionsFileUnreadableError } from './storage';

function tempFile(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yo-grader-storage-'));
  return path.join(dir, 'revisions.json');
}

function revision(id: string, createdAt = new Date().toISOString()): RevisionGradingResult {
  return {
    id,
    createdAt,
    subject: 'math',
    totalScore: 3,
    maxScore: 6,
    confidence: 'High',
    tasks: [
      {
        taskId: '1',
        score: 3,
        maxScore: 6,
        status: 'completed',
        skills: [{ skill: 'derivatives', performance: 'adequate' }],
        whatIsCorrect: '',
        correctApproach: '',
      },
    ],
  };
}

const CORRUPT = '[\n<<<<<<< HEAD\n  {"id": "rev_a"}\n=======\n  {"id": "rev_b"}\n>>>>>>> branch\n]\n';

test('L1: a corrupt file throws a clear error instead of reading as []', async () => {
  const file = tempFile();
  fs.writeFileSync(file, CORRUPT);
  const store = createRevisionStore(file);
  await assert.rejects(store.getRevisions(), (err: Error) => {
    assert.ok(err instanceof RevisionsFileUnreadableError);
    assert.match(err.message, /revisions\.json is unreadable/);
    assert.match(err.message, /no backup/i);
    return true;
  });
});

test('L1: a corrupt file is left byte-identical after a save or delete attempt', async () => {
  const file = tempFile();
  fs.writeFileSync(file, CORRUPT);
  const store = createRevisionStore(file);
  await assert.rejects(store.saveRevision(revision('rev_new')), RevisionsFileUnreadableError);
  await assert.rejects(store.deleteRevision('rev_a'), RevisionsFileUnreadableError);
  assert.equal(fs.readFileSync(file, 'utf8'), CORRUPT);
  assert.equal(fs.existsSync(`${file}.bak`), false, 'a corrupt file is never copied to the backup');
});

test('L1: a JSON value that is not an array is unreadable too', async () => {
  const file = tempFile();
  fs.writeFileSync(file, '{"revisions": []}');
  await assert.rejects(createRevisionStore(file).saveRevision(revision('x')), /not a JSON array/);
  assert.equal(fs.readFileSync(file, 'utf8'), '{"revisions": []}');
});

test('L1: a save keeps the previous good file as .bak, and the error mentions it once the file breaks', async () => {
  const file = tempFile();
  const store = createRevisionStore(file);
  await store.saveRevision(revision('rev_1'));
  assert.equal(fs.existsSync(`${file}.bak`), false, 'nothing to back up before the first file exists');
  const afterFirst = fs.readFileSync(file, 'utf8');

  await store.saveRevision(revision('rev_2'));
  assert.equal(fs.readFileSync(`${file}.bak`, 'utf8'), afterFirst);
  assert.deepEqual((await store.getRevisions()).map((r) => r.id).sort(), ['rev_1', 'rev_2']);

  fs.writeFileSync(file, '[{"id": ');
  await assert.rejects(store.getRevisions(), /revisions\.json\.bak/);
});

test('L1: writes leave no temp files behind', async () => {
  const file = tempFile();
  const store = createRevisionStore(file);
  await store.saveRevision(revision('rev_1'));
  await store.deleteRevision('rev_1');
  assert.deepEqual(fs.readdirSync(path.dirname(file)).sort(), ['revisions.json', 'revisions.json.bak']);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), []);
});

test('L1: concurrent saves are serialized, so none is lost', async () => {
  const file = tempFile();
  const store = createRevisionStore(file);
  const ids = Array.from({ length: 20 }, (_, i) => `rev_${i}`);
  await Promise.all(ids.map((id) => store.saveRevision(revision(id))));
  assert.deepEqual((await store.getRevisions()).map((r) => r.id).sort(), [...ids].sort());
});

test('a missing or empty file reads as no grades', async () => {
  const file = tempFile();
  assert.deepEqual(await createRevisionStore(file).getRevisions(), []);
  fs.writeFileSync(file, '');
  assert.deepEqual(await createRevisionStore(file).getRevisions(), []);
});

test('deleteRevision answers false for an unknown id and leaves the file alone', async () => {
  const file = tempFile();
  const store = createRevisionStore(file);
  await store.saveRevision(revision('rev_1'));
  const before = fs.readFileSync(file, 'utf8');
  assert.equal(await store.deleteRevision('nope'), false);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
});
