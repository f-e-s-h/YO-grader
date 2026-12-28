import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ERROR_CLASSES, type RevisionGradingResult } from '@contract/types';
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

function valkolakki(id: string, createdAt: string, totalScore: number, taskId = '1'): RevisionGradingResult {
  const r = revision(id, createdAt);
  return {
    ...r,
    source: 'valkolakki',
    examKey: 'valkolakki:math/2025',
    totalScore,
    tasks: [{ ...r.tasks[0], taskId }],
  };
}

const day = (n: number) => new Date(Date.UTC(2026, 0, n)).toISOString();

test('T2: a regrade replaces the earlier grade and carries its score into attempts, oldest first', async () => {
  const store = createRevisionStore(tempFile());
  await store.saveRevision(valkolakki('rev_1', day(1), 4));
  await store.saveRevision(valkolakki('rev_2', day(2), 7));
  const saved = await store.saveRevision(valkolakki('rev_3', day(3), 9));

  const all = await store.getRevisions();
  assert.deepEqual(
    all.map((r) => r.id),
    ['rev_3']
  );
  const expected = [
    { createdAt: day(1), totalScore: 4, maxScore: 6 },
    { createdAt: day(2), totalScore: 7, maxScore: 6 },
  ];
  assert.deepEqual(all[0].attempts, expected);
  assert.deepEqual(saved.attempts, expected, 'saveRevision returns the grade as saved');
});

test('T2: other tasks, other exams and non-Valkolakki grades get no attempts', async () => {
  const store = createRevisionStore(tempFile());
  await store.saveRevision(valkolakki('rev_1', day(1), 4, '1'));
  const otherTask = await store.saveRevision(valkolakki('rev_2', day(2), 5, '2'));
  const otherExam = await store.saveRevision({ ...valkolakki('rev_3', day(3), 5), examKey: 'valkolakki:math/2024' });
  const upload = await store.saveRevision(revision('rev_4', day(4)));
  for (const r of [otherTask, otherExam, upload]) assert.equal(r.attempts, undefined);
  assert.equal((await store.getRevisions()).length, 4);
});

test('T2: saving the same id again does not count it as an attempt', async () => {
  const store = createRevisionStore(tempFile());
  await store.saveRevision(valkolakki('rev_1', day(1), 4));
  const again = await store.saveRevision(valkolakki('rev_1', day(1), 5));
  assert.equal(again.attempts, undefined);
});

test('T2: at most 20 attempts are kept, the newest ones', async () => {
  const store = createRevisionStore(tempFile());
  for (let i = 1; i <= 25; i++) await store.saveRevision(valkolakki(`rev_${i}`, day(i), i % 7));
  const [latest] = await store.getRevisions();
  assert.equal(latest.id, 'rev_25');
  assert.equal(latest.attempts!.length, 20);
  assert.equal(latest.attempts![0].createdAt, day(5));
  assert.equal(latest.attempts![19].createdAt, day(24));
});

test('T4: old grades read with their error type normalized; a missing one stays missing', async () => {
  const file = tempFile();
  const r = revision('rev_old');
  const tasks = [
    { ...r.tasks[0], taskId: '1', errorClassification: 'Sign mistake' },
    { ...r.tasks[0], taskId: '2', errorClassification: 'calculation error' },
    { ...r.tasks[0], taskId: '3', errorClassification: 'None' },
    { ...r.tasks[0], taskId: '4' },
  ];
  fs.writeFileSync(file, JSON.stringify([{ ...r, tasks }]));
  const [read] = await createRevisionStore(file).getRevisions();
  assert.deepEqual(
    read.tasks.map((t) => t.errorClassification),
    ['other', 'calculation_error', 'None', undefined]
  );
  assert.equal('errorClassification' in read.tasks[3], false);
});

test('T9: import adds new ids, replaces older ones, keeps newer or equal ones', async () => {
  const file = tempFile();
  const store = createRevisionStore(file);
  await store.saveRevision(revision('rev_a', day(5)));
  await store.saveRevision(revision('rev_b', day(5)));
  await store.saveRevision(revision('rev_c', day(5)));

  const counts = await store.importRevisions([
    { ...revision('rev_a', day(6)), totalScore: 6 }, // newer: replaced
    { ...revision('rev_b', day(4)), totalScore: 0 }, // older: kept
    { ...revision('rev_c', day(5)), totalScore: 0 }, // same time: kept
    revision('rev_d', day(1)), // new: added
  ]);
  assert.deepEqual(counts, { added: 1, replaced: 1, kept: 2 });

  const byId = Object.fromEntries((await store.getRevisions()).map((r) => [r.id, r]));
  assert.deepEqual(Object.keys(byId).sort(), ['rev_a', 'rev_b', 'rev_c', 'rev_d']);
  assert.equal(byId.rev_a.totalScore, 6);
  assert.equal(byId.rev_b.totalScore, 3);
  assert.equal(byId.rev_c.totalScore, 3);
});

test('T9: an import that changes nothing does not write', async () => {
  const file = tempFile();
  const store = createRevisionStore(file);
  await store.saveRevision(revision('rev_a', day(5)));
  const before = fs.statSync(file).mtimeMs;
  const bak = fs.existsSync(`${file}.bak`);
  assert.deepEqual(await store.importRevisions([revision('rev_a', day(1))]), { added: 0, replaced: 0, kept: 1 });
  assert.equal(fs.statSync(file).mtimeMs, before);
  assert.equal(fs.existsSync(`${file}.bak`), bak);
});

test('T4: every ERROR_CLASSES value reads as itself; case, spaces and hyphens are forgiven; the rest is other', async () => {
  const cases: [unknown, string][] = [
    ...ERROR_CLASSES.map((c): [unknown, string] => [c, c]),
    ['none', 'None'],
    [' NONE ', 'None'],
    ['Calculation error', 'calculation_error'],
    ['units-error', 'units_error'],
    ['laskuvirhe', 'other'],
    ['sign_error', 'other'],
    ['', 'other'],
    [3, 'other'],
  ];
  const file = tempFile();
  const r = revision('rev_old');
  const tasks = cases.map(([stored], i) => ({ ...r.tasks[0], taskId: String(i), errorClassification: stored }));
  fs.writeFileSync(file, JSON.stringify([{ ...r, tasks }]));
  const [read] = await createRevisionStore(file).getRevisions();
  assert.deepEqual(
    read.tasks.map((t) => t.errorClassification),
    cases.map(([, expected]) => expected)
  );
});

test('L19: Valkolakki grades of one exam that lack a task id are not the same task', async () => {
  const store = createRevisionStore(tempFile());
  await store.saveRevision(valkolakki('rev_1', day(1), 4, ''));
  const second = await store.saveRevision(valkolakki('rev_2', day(2), 5, ''));
  assert.equal(second.attempts, undefined);
  assert.equal((await store.getRevisions()).length, 2);
});

test('L19: a saved skill tag that maps to no skill is kept, also after the next save', async () => {
  const file = tempFile();
  const old = { ...revision('rev_old', '2026-01-01T10:00:00.000Z'), subject: 'physics' as const };
  old.tasks[0].skills = [
    { skill: 'differential equations', performance: 'weak' },
    { skill: 'optics', performance: 'strong' },
  ];
  fs.writeFileSync(file, JSON.stringify([old]));
  const store = createRevisionStore(file);
  // Every save writes the normalized grades back, so a tag dropped on read would be gone from the file.
  await store.saveRevision(revision('rev_new'));
  const saved: RevisionGradingResult[] = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(saved.find((r) => r.id === 'rev_old')!.tasks[0].skills, old.tasks[0].skills);
});

/** A grade of Valkolakki task 1 for `answerText`. */
const taskGrade = (id: string, day: number, answerText: string, more: Partial<RevisionGradingResult> = {}) => ({
  ...revision(id, `2026-01-0${day}T10:00:00.000Z`),
  source: 'valkolakki' as const,
  examKey: 'valkolakki:matematiikka-pitka/kevat-2025',
  submission: { answerText, questionText: '', hvpText: '', imageCount: 0 },
  ...more,
});

test('T13: a correction is saved beside the model score, dated after the last change, and can be removed', async () => {
  const store = createRevisionStore(tempFile());
  const future = new Date(Date.now() + 60_000).toISOString();
  await store.saveRevision(revision('a', future));
  const correction = { totalScore: 5, note: 'x', correctedAt: '2026-01-02T00:00:00.000Z' };
  const saved = await store.setCorrection('a', correction);
  assert.deepEqual([saved!.totalScore, saved!.correction], [3, correction]);
  assert.ok(Date.parse(saved!.updatedAt!) > Date.parse(future), "even when another computer's clock was ahead");
  assert.deepEqual((await store.getRevisions())[0].correction, correction);
  const removed = await store.setCorrection('a', undefined);
  assert.ok(!('correction' in removed!));
  assert.ok(Date.parse(removed!.updatedAt!) > Date.parse(saved!.updatedAt!));
  assert.equal(await store.setCorrection('missing', correction), undefined);
});

test('T13: importing an older backup keeps a later correction; a corrected backup replaces an uncorrected grade', async () => {
  const store = createRevisionStore(tempFile());
  await store.saveRevision(revision('a', '2026-01-01T10:00:00.000Z'));
  const backup = await store.getRevisions();
  await store.setCorrection('a', { totalScore: 5, correctedAt: '2026-01-02T00:00:00.000Z' });
  const corrected = await store.getRevisions();
  assert.deepEqual(await store.importRevisions(backup), { added: 0, replaced: 0, kept: 1 });
  assert.equal((await store.getRevisions())[0].correction?.totalScore, 5);
  const other = createRevisionStore(tempFile());
  await other.importRevisions(backup);
  assert.deepEqual(await other.importRevisions(corrected), { added: 0, replaced: 1, kept: 0 });
});

test('T13, T16, T22: a replaced grade leaves its corrected score, its cost and whether the answer changed', async () => {
  const store = createRevisionStore(tempFile());
  const usage = { inputTokens: 1, outputTokens: 1, costUsd: 0.01 };
  const grader = { provider: 'DeepSeek' as const, model: 'm', durationMs: 1, usage };
  await store.saveRevision(taskGrade('a', 1, 'x = 1', { grader }));
  await store.setCorrection('a', { totalScore: 4.5, correctedAt: '2026-01-01T11:00:00.000Z' });
  await store.saveRevision(taskGrade('b', 2, ' x = 1\n'));
  await store.saveRevision(taskGrade('c', 3, 'x = 2'));
  const image = { answerText: 'x = 2', questionText: '', hvpText: '', imageCount: 1 };
  await store.saveRevision(taskGrade('d', 4, '', { submission: image }));
  const last = await store.saveRevision(taskGrade('e', 5, 'x = 2'));
  assert.deepEqual(last.attempts, [
    { createdAt: '2026-01-01T10:00:00.000Z', totalScore: 4.5, maxScore: 6, answerChanged: false, costUsd: 0.01 },
    { createdAt: '2026-01-02T10:00:00.000Z', totalScore: 3, maxScore: 6, answerChanged: true },
    { createdAt: '2026-01-03T10:00:00.000Z', totalScore: 3, maxScore: 6 },
    { createdAt: '2026-01-04T10:00:00.000Z', totalScore: 3, maxScore: 6 },
  ]);
});
