import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { RevisionGradingResult } from '@contract/types';
import { createRevisionStore } from '../storage';
import { withSync } from '../app';
import { createSyncService, SyncError } from './service';

function grade(id: string, createdAt: string, taskId = '4', totalScore = 3): RevisionGradingResult {
  return {
    id,
    createdAt,
    subject: 'math',
    source: 'valkolakki',
    examKey: 'valkolakki:math/2025',
    totalScore,
    maxScore: 6,
    confidence: 'High',
    tasks: [
      {
        taskId,
        score: totalScore,
        maxScore: 6,
        status: 'completed',
        skills: [],
        whatIsCorrect: '',
        correctApproach: '',
      },
    ],
  };
}

/** A fresh temp "Google Drive" folder. */
function drive() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'yo-grader-drive-'));
}

/** One computer: its own data folder, store and sync service (pushes at once, never polls). */
function computer(name: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `yo-grader-${name}-`));
  const base = createRevisionStore(path.join(dir, 'revisions.json'));
  const sync = createSyncService(base, {
    stateFile: path.join(dir, 'sync.json'),
    hostname: name,
    detect: () => [],
    pushDelayMs: 1,
    log: () => {},
  });
  return { dir, base, sync, store: withSync(base, sync) };
}

const ids = async (c: ReturnType<typeof computer>) => (await c.base.getRevisions()).map((r) => r.id);

test('two computers: a grade on one appears on the other; a deletion follows; a regrade keeps one grade', async () => {
  const folder = drive();
  const school = computer('SCHOOL-LAPTOP');
  const home = computer('HOME-PC');

  const enabled = await school.sync.enable(folder);
  assert.equal(enabled.enabled, true);
  assert.equal(enabled.folder, path.join(folder, 'YO Grader'));
  assert.ok(fs.existsSync(path.join(folder, 'YO Grader', 'LUE MINUT - README.txt')));
  await home.sync.enable(path.join(folder, 'YO Grader')); // the YO Grader folder itself works too

  // Graded at school, pushed; home pulls it.
  await school.store.saveRevision(grade('g1', '2026-01-01T10:00:00Z', '1'));
  await school.sync.flush();
  const files = fs.readdirSync(path.join(folder, 'YO Grader')).filter((n) => n.endsWith('.yograder-sync.json'));
  assert.equal(files.length, 2);
  assert.ok(files.some((n) => n.startsWith('SCHOOL-LAPTOP_')));
  let status = await home.sync.syncNow();
  assert.deepEqual(await ids(home), ['g1']);
  assert.deepEqual(status.lastResult, { added: 1, updated: 0, removed: 0 });
  assert.deepEqual(
    status.devices.map((d) => [d.name, d.revisionCount, d.current]),
    [
      ['HOME-PC', 1, true],
      ['SCHOOL-LAPTOP', 1, false],
    ]
  );

  // Deleted at home; school drops it and it doesn't come back.
  await home.store.deleteRevision('g1');
  await home.sync.flush();
  await school.sync.syncNow();
  assert.deepEqual(await ids(school), []);
  await home.sync.syncNow();
  assert.deepEqual(await ids(home), []);

  // Task 4 graded at school, regraded at home: both keep only the regrade, with the first as an attempt.
  await school.store.saveRevision(grade('first', '2026-01-02T10:00:00Z', '4', 2));
  await school.sync.flush();
  await home.sync.syncNow();
  await home.store.saveRevision(grade('second', '2026-01-03T10:00:00Z', '4', 5));
  await home.sync.flush();
  await school.sync.syncNow();
  const [kept] = await school.base.getRevisions();
  assert.deepEqual(await ids(school), ['second']);
  assert.deepEqual(kept.attempts, [{ createdAt: '2026-01-02T10:00:00Z', totalScore: 2, maxScore: 6 }]);
});

test('a half-written file from the other computer is skipped with a warning; nothing is lost', async () => {
  const folder = drive();
  const home = computer('HOME-PC');
  await home.sync.enable(folder);
  await home.store.saveRevision(grade('mine', '2026-01-01T10:00:00Z'));
  await home.sync.flush();
  fs.writeFileSync(path.join(folder, 'YO Grader', 'SCHOOL_abcdef12.yograder-sync.json'), '{"format":1,"revis');
  const status = await home.sync.syncNow();
  assert.equal(status.error, undefined);
  assert.match(status.warnings?.[0] ?? '', /Could not read SCHOOL_abcdef12/);
  assert.deepEqual(await ids(home), ['mine']);
});

test('enable: a missing or relative folder is a SyncError; disable keeps the files', async () => {
  const home = computer('HOME-PC');
  await assert.rejects(
    home.sync.enable(path.join(drive(), 'nope')),
    (e) => e instanceof SyncError && /not found/.test(e.message)
  );
  await assert.rejects(home.sync.enable('Oma Drive'), SyncError);
  await assert.rejects(home.sync.enable('  '), SyncError);
  assert.equal((await home.sync.status()).enabled, false);

  const folder = drive();
  await home.sync.enable(folder);
  const off = await home.sync.disable();
  assert.equal(off.enabled, false);
  assert.equal(off.folder, undefined);
  assert.ok(fs.readdirSync(path.join(folder, 'YO Grader')).some((n) => n.endsWith('.yograder-sync.json')));
  // The setting is kept on disk: a restart stays off.
  assert.equal(JSON.parse(fs.readFileSync(path.join(home.dir, 'sync.json'), 'utf8')).folder, undefined);
});

test('a drive folder that disappeared (Drive not running) is an error on the status, not a crash', async () => {
  const folder = drive();
  const home = computer('HOME-PC');
  await home.sync.enable(folder);
  fs.rmSync(path.join(folder, 'YO Grader'), { recursive: true });
  const status = await home.sync.syncNow();
  assert.match(status.error ?? '', /not available/);
});

test('changes are pushed once after a burst of grades (debounced)', async () => {
  const folder = drive();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yo-grader-debounce-'));
  const base = createRevisionStore(path.join(dir, 'revisions.json'));
  const sync = createSyncService(base, {
    stateFile: path.join(dir, 'sync.json'),
    hostname: 'PC',
    detect: () => [],
    pushDelayMs: 50,
    log: () => {},
  });
  const store = withSync(base, sync);
  await sync.enable(folder);
  const own = fs.readdirSync(path.join(folder, 'YO Grader')).find((n) => n.endsWith('.yograder-sync.json'))!;
  const file = path.join(folder, 'YO Grader', own);
  await store.saveRevision(grade('a', '2026-01-01T00:00:00Z', '1'));
  await store.saveRevision(grade('b', '2026-01-01T00:00:01Z', '2'));
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).revisions.length, 0, 'not written yet');
  await new Promise((r) => setTimeout(r, 150));
  await sync.flush();
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).revisions.length, 2);
});

test("L12: broken grades in the other computer's file are skipped and named in a warning; the good ones are merged", async () => {
  const folder = drive();
  const home = computer('HOME-PC');
  await home.sync.enable(folder);
  await home.store.saveRevision(grade('mine', '2026-01-01T10:00:00Z', '1'));
  await home.sync.flush();
  const { tasks: _tasks, ...noTasks } = grade('no-tasks', '2026-01-02T10:00:00Z', '3');
  const writeSchool = (revisions: unknown[]) =>
    fs.writeFileSync(
      path.join(folder, 'YO Grader', 'SCHOOL_abcdef12.yograder-sync.json'),
      JSON.stringify({
        format: 1,
        deviceId: 'abcdef123456',
        deviceName: 'SCHOOL',
        updatedAt: '2026-01-03T10:00:00Z',
        revisions,
        deleted: [],
      })
    );

  writeSchool([{ id: 'bad1' }, grade('good', '2026-01-02T10:00:00Z', '2'), noTasks, null]);
  const status = await home.sync.syncNow();
  assert.equal(status.error, undefined);
  assert.deepEqual(status.lastResult, { added: 1, updated: 0, removed: 0 });
  assert.deepEqual(await ids(home), ['good', 'mine']);
  assert.deepEqual(status.warnings, [
    'Skipped 3 broken grades in SCHOOL_abcdef12.yograder-sync.json: Grade 1 (bad1) has no valid createdAt date; ' +
      'Grade 3 (no-tasks) needs a tasks list; Grade 4 is not an object.',
  ]);

  // Many broken grades: the first five are named, the rest counted.
  writeSchool(Array.from({ length: 7 }, (_, i) => ({ id: `bad${i + 1}` })));
  const [many] = (await home.sync.syncNow()).warnings!;
  assert.match(many, /^Skipped 7 broken grades .*\(bad5\) [^;]*; and 2 more\.$/);
  assert.deepEqual(await ids(home), ['good', 'mine'], 'a grade already here is never dropped');

  // The file is repaired: the warning goes away.
  writeSchool([grade('good', '2026-01-02T10:00:00Z', '2')]);
  assert.equal((await home.sync.syncNow()).warnings, undefined);
});

test('L19: a deleted regrade stays deleted when the other computer still holds the older grade of the task', async () => {
  const folder = drive();
  const home = computer('HOME-PC');
  const school = computer('SCHOOL-LAPTOP');
  await home.sync.enable(folder);
  // Graded and regraded at home, deleted there; school comes online with the first grade only.
  await home.store.saveRevision(grade('first', '2026-01-02T10:00:00Z', '4', 2));
  await school.base.saveRevision(grade('first', '2026-01-02T10:00:00Z', '4', 2));
  const regrade = await home.store.saveRevision(grade('second', '2026-01-03T10:00:00Z', '4', 5));
  assert.equal(regrade.attempts?.length, 1);
  await home.store.deleteRevision('second');
  await home.sync.flush();
  await school.sync.enable(folder);
  assert.deepEqual(await ids(school), []);
  await home.sync.syncNow();
  assert.deepEqual(await ids(home), []);
});

test('L17: an old deletion leaves sync.json once the other computer has synced without the grade', async () => {
  const folder = drive();
  const home = computer('HOME-PC');
  const stateFile = path.join(home.dir, 'sync.json');
  const old = { id: 'gone', deletedAt: '2020-01-01T00:00:00Z' };
  fs.writeFileSync(stateFile, JSON.stringify({ deviceId: 'abcdef123456', deleted: [old] }));
  const saved = () => JSON.parse(fs.readFileSync(stateFile, 'utf8')).deleted.map((d: { id: string }) => d.id);
  const school = path.join(folder, 'YO Grader', 'SCHOOL_12345678.yograder-sync.json');
  const writeSchool = (updatedAt: string) =>
    fs.writeFileSync(
      school,
      JSON.stringify({ format: 1, deviceId: '12345678', updatedAt, revisions: [], deleted: [] })
    );
  fs.mkdirSync(path.dirname(school));
  writeSchool('2019-12-31T00:00:00Z');
  await home.sync.enable(folder);
  assert.deepEqual(saved(), ['gone'], "the other computer hasn't synced since");
  fs.writeFileSync(school, '{"format": 1, "revi');
  await home.sync.syncNow();
  assert.deepEqual(saved(), ['gone'], "the other computer's file can't be read");
  writeSchool('2020-01-02T00:00:00Z');
  await home.sync.syncNow();
  assert.deepEqual(saved(), []);
});

test('T13: a correction, and its removal, reach the other computer whichever one syncs first', async () => {
  const folder = drive();
  const home = computer('HOME-PC');
  const school = computer('SCHOOL-LAPTOP');
  await home.sync.enable(folder);
  await home.store.saveRevision(grade('g1', '2026-01-02T10:00:00Z'));
  await home.sync.flush();
  await school.sync.enable(folder);
  const correct = async (c: typeof home, other: typeof home, totalScore: number | undefined) => {
    await c.store.setCorrection(
      'g1',
      totalScore === undefined ? undefined : { totalScore, correctedAt: new Date().toISOString() }
    );
    await other.sync.syncNow(); // Still has, and writes, the old score.
    await c.sync.syncNow();
    await other.sync.syncNow();
    for (const one of [c, other]) assert.equal((await one.base.getRevisions())[0].correction?.totalScore, totalScore);
  };
  await correct(home, school, 5);
  await correct(school, home, 4);
  await correct(home, school, undefined);
});
