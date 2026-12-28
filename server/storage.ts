import fs from 'fs';
import path from 'path';
import type { GradeCorrection, RevisionAttempt, RevisionGradingResult } from '@contract/types';
import { valkolakkiTaskKey } from '@domain/attempts';
import { effectiveScore } from '@domain/correction';
import { toErrorClass } from '@domain/errorClasses';
import { canonicalizeSkill, inferTaskSkill, performanceFromScore } from '@domain/skills';

/** T2: how many earlier grades of one task are kept on the newest grade. */
export const MAX_ATTEMPTS = 20;

/**
 * Older grades may store skills as plain or non-canonical strings, or none at all: canonicalize
 * the tags, and infer one skill for an untagged task, so Skills can match tags exactly. A stored
 * error type outside `ERROR_CLASSES` reads as `other` (T4); a missing one stays missing.
 *
 * Not `resolveTaskSkills`, which grading uses (L19): it drops a tag it can't map, and since every save writes the
 * normalized grades back, an old grade would lose that tag for good. Here such a tag is kept as it is.
 */
function normalizeRevisions(revisions: RevisionGradingResult[]): RevisionGradingResult[] {
  return revisions.map((rev) => {
    const subject = rev.subject || 'math';
    const tasks = (rev.tasks || []).map((t) => {
      const tags: any[] = Array.isArray(t.skills) ? t.skills : [];
      const skills =
        tags.length > 0
          ? tags.map((s) => {
              const raw = typeof s === 'string' ? s : s?.skill;
              return { skill: canonicalizeSkill(raw, subject) || raw, performance: s?.performance || 'strong' };
            })
          : [
              {
                skill: inferTaskSkill(t, subject, rev.taskLabel),
                performance: performanceFromScore(t.score, t.maxScore),
              },
            ];
      const task = { ...t, skills };
      if (t.errorClassification != null) task.errorClassification = toErrorClass(t.errorClassification);
      return task;
    });
    return { ...rev, tasks };
  });
}

/** Milliseconds of an ISO date; 0 when it doesn't parse, so a bad date sorts as oldest. */
export const time = (iso: string) => {
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : t;
};

/** T13: when a grade last changed: made, or corrected since. Of two copies of a grade, the newer one is right. */
export const changedAt = (r: RevisionGradingResult) => time(r.updatedAt ?? r.createdAt);

/** Attempts oldest first, each grading once (the first one listed wins), the newest MAX_ATTEMPTS. */
export function uniqueAttempts(attempts: RevisionAttempt[]): RevisionAttempt[] {
  const seen = new Set<string>();
  const unique = attempts.filter((a) => !seen.has(a.createdAt) && seen.add(a.createdAt));
  return unique.sort((a, b) => time(a.createdAt) - time(b.createdAt)).slice(-MAX_ATTEMPTS);
}

/**
 * T22: whether two grades are for different answers; undefined when that isn't known (a grade from before Round 2, or
 * screenshots, which aren't stored).
 */
function answersDiffer(a: RevisionGradingResult, b: RevisionGradingResult): boolean | undefined {
  if (!a.submission || !b.submission || a.submission.imageCount !== 0 || b.submission.imageCount !== 0)
    return undefined;
  return a.submission.answerText.trim() !== b.submission.answerText.trim();
}

/**
 * T2: the attempts to keep on a new grade that replaces `replaced` (earlier grades of the same task):
 * each replaced grade's own attempts and the grade itself, oldest first, the newest MAX_ATTEMPTS. A replaced grade
 * counts with its corrected score (T13), and says what it cost (T16) and whether the next answer was new (T22).
 */
export function carryAttempts(revision: RevisionGradingResult, replaced: RevisionGradingResult[]): RevisionAttempt[] {
  const attempts = [revision, ...replaced].flatMap((r) => (Array.isArray(r.attempts) ? r.attempts : []));
  const grades = [revision, ...replaced];
  for (const r of replaced) {
    // The grading right after this one. Only a whole grade has the answer to compare with; an attempt doesn't.
    const next = [...grades, ...attempts]
      .filter((other) => time(other.createdAt) > time(r.createdAt))
      .sort((a, b) => time(a.createdAt) - time(b.createdAt))[0];
    const nextGrade = grades.find((g) => g.createdAt === next?.createdAt);
    const answerChanged = nextGrade && answersDiffer(r, nextGrade);
    const costUsd = r.grader?.usage?.costUsd;
    attempts.push({
      createdAt: r.createdAt,
      totalScore: effectiveScore(r),
      maxScore: r.maxScore,
      ...(answerChanged !== undefined ? { answerChanged } : {}),
      ...(costUsd !== undefined ? { costUsd } : {}),
    });
  }
  return uniqueAttempts(attempts);
}

/** T9: what an import did: grades added (new id), replaced (newer than the saved one) and kept (not newer). */
export interface ImportCounts {
  added: number;
  replaced: number;
  kept: number;
}

/**
 * The grades file exists but is not a JSON array (a merge-conflict marker, a hand edit, a disk
 * error). Nothing is written while this is the case, so the file stays as it was for repair.
 */
export class RevisionsFileUnreadableError extends Error {
  constructor(displayPath: string, backupExists: boolean, detail: string) {
    super(
      `${displayPath} is unreadable (${detail}), so grades can't be loaded or saved. The file was left untouched. ` +
        (backupExists
          ? `A backup of the last good file exists: ${displayPath}.bak. Fix ${displayPath} or replace it with the backup, then try again.`
          : `There is no backup (${displayPath}.bak). Fix the JSON in ${displayPath}, then try again.`)
    );
    this.name = 'RevisionsFileUnreadableError';
  }
}

export interface RevisionStore {
  getRevisions(): Promise<RevisionGradingResult[]>;
  saveRevision(revision: RevisionGradingResult): Promise<RevisionGradingResult>;
  deleteRevision(id: string): Promise<boolean>;
  importRevisions(revisions: RevisionGradingResult[]): Promise<ImportCounts>;
  /**
   * T13: sets a grade's correction, or removes it (undefined). Resolves to the grade as saved, or undefined when no
   * grade has this id.
   */
  setCorrection(id: string, correction: GradeCorrection | undefined): Promise<RevisionGradingResult | undefined>;
  /**
   * 0.3.0 (sync): one serialized read → `change` → write step. `change` gets the grades newest first and returns
   * the new list, or null for no change (nothing is written). Resolves to what `change` returned.
   */
  update(
    change: (revisions: RevisionGradingResult[]) => RevisionGradingResult[] | null
  ): Promise<RevisionGradingResult[] | null>;
  /** T21: calls `listener` after every write that changed the saved grades. Returns a function that stops it. */
  onChanged(listener: () => void): () => void;
}

/**
 * Grades stored in one JSON file. Reads throw on a file that doesn't parse (never `[]`, which the
 * next save would write over everything). Writes go one at a time through a promise queue; each
 * writes a temp file and renames it over the real one (atomic on one filesystem), after copying
 * the previous good file to `<file>.bak`.
 */
export function createRevisionStore(filePath: string): RevisionStore {
  const backupPath = `${filePath}.bak`;
  const relative = path.relative(process.cwd(), filePath);
  const displayPath = (relative && !relative.startsWith('..') ? relative : filePath).split(path.sep).join('/');
  let writeQueue: Promise<unknown> = Promise.resolve();
  let tempCounter = 0;
  const listeners = new Set<() => void>();

  /** The stored grades as they are on disk; [] when the file doesn't exist yet or is empty. */
  async function readRaw(): Promise<RevisionGradingResult[]> {
    let content: string;
    try {
      content = await fs.promises.readFile(filePath, 'utf8');
    } catch (error: any) {
      if (error?.code === 'ENOENT') return [];
      throw error;
    }
    if (content.trim() === '') return [];
    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch (error: any) {
      throw new RevisionsFileUnreadableError(displayPath, fs.existsSync(backupPath), error?.message || 'invalid JSON');
    }
    if (!Array.isArray(parsed)) {
      throw new RevisionsFileUnreadableError(displayPath, fs.existsSync(backupPath), 'not a JSON array');
    }
    return parsed as RevisionGradingResult[];
  }

  async function writeAtomically(revisions: RevisionGradingResult[]): Promise<void> {
    await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
    const tempPath = `${filePath}.${process.pid}.${++tempCounter}.tmp`;
    try {
      await fs.promises.writeFile(tempPath, JSON.stringify(revisions, null, 2), 'utf8');
      // Only reached after readRaw parsed the current file, so the backup is always a good file.
      if (fs.existsSync(filePath)) await fs.promises.copyFile(filePath, backupPath);
      await fs.promises.rename(tempPath, filePath);
    } catch (error) {
      await fs.promises.rm(tempPath, { force: true }).catch(() => {});
      throw error;
    }
    for (const listener of listeners) listener();
  }

  /** Runs read-modify-write steps one at a time, so two saves can't lose each other's grade. */
  function serialized<T>(step: () => Promise<T>): Promise<T> {
    const result = writeQueue.then(step, step);
    writeQueue = result.catch(() => {});
    return result;
  }

  async function getRevisions(): Promise<RevisionGradingResult[]> {
    const revisions = normalizeRevisions(await readRaw());
    return revisions.sort((a, b) => time(b.createdAt) - time(a.createdAt));
  }

  /**
   * Saves a grade as the newest one. A Valkolakki grade replaces any earlier grade for the same
   * task, so re-grading a task ("Arvioi uudelleen") doesn't count the same answer twice in Skills;
   * the replaced grades' scores are kept in the new grade's `attempts` (T2). Returns the grade as saved.
   */
  function saveRevision(revision: RevisionGradingResult): Promise<RevisionGradingResult> {
    return serialized(async () => {
      const existing = await getRevisions();
      const key = valkolakkiTaskKey(revision);
      const isSameTask = (r: RevisionGradingResult) => key !== undefined && valkolakkiTaskKey(r) === key;
      const replaced = existing.filter((r) => r.id !== revision.id && isSameTask(r));
      const revisions = existing.filter((r) => r.id !== revision.id && !isSameTask(r));
      let saved = revision;
      if (replaced.length > 0) saved = { ...revision, attempts: carryAttempts(revision, replaced) };
      revisions.unshift(saved);
      await writeAtomically(revisions);
      return saved;
    });
  }

  /**
   * T9: merges grades from a backup by id. A new id is added; an existing id is replaced only when
   * the imported grade changed later (`changedAt`), else the saved one is kept. Writes once, only when
   * something changed.
   */
  function importRevisions(imported: RevisionGradingResult[]): Promise<ImportCounts> {
    return serialized(async () => {
      const revisions = await getRevisions();
      const indexById = new Map(revisions.map((r, i) => [r.id, i]));
      const counts: ImportCounts = { added: 0, replaced: 0, kept: 0 };
      for (const revision of imported) {
        const index = indexById.get(revision.id);
        if (index === undefined) {
          indexById.set(revision.id, revisions.length);
          revisions.push(revision);
          counts.added++;
        } else if (changedAt(revision) > changedAt(revisions[index])) {
          revisions[index] = revision;
          counts.replaced++;
        } else {
          counts.kept++;
        }
      }
      if (counts.added + counts.replaced > 0) {
        revisions.sort((a, b) => time(b.createdAt) - time(a.createdAt));
        await writeAtomically(revisions);
      }
      return counts;
    });
  }

  /** False when no grade has this id. */
  function deleteRevision(id: string): Promise<boolean> {
    return serialized(async () => {
      const revisions = await getRevisions();
      const filtered = revisions.filter((r) => r.id !== id);
      if (filtered.length === revisions.length) return false;
      await writeAtomically(filtered);
      return true;
    });
  }

  function setCorrection(
    id: string,
    correction: GradeCorrection | undefined
  ): Promise<RevisionGradingResult | undefined> {
    return serialized(async () => {
      const revisions = await getRevisions();
      const index = revisions.findIndex((r) => r.id === id);
      if (index < 0) return undefined;
      const { correction: _old, ...rest } = revisions[index];
      // Always later than the last change, so sync keeps this one even when the other computer's clock is ahead.
      const updatedAt = new Date(Math.max(Date.now(), changedAt(rest) + 1)).toISOString();
      const saved = { ...rest, ...(correction ? { correction } : {}), updatedAt };
      revisions[index] = saved;
      await writeAtomically(revisions);
      return saved;
    });
  }

  function update(
    change: (revisions: RevisionGradingResult[]) => RevisionGradingResult[] | null
  ): Promise<RevisionGradingResult[] | null> {
    return serialized(async () => {
      const next = change(await getRevisions());
      if (next) await writeAtomically([...next].sort((a, b) => time(b.createdAt) - time(a.createdAt)));
      return next;
    });
  }

  function onChanged(listener: () => void): () => void {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }

  return { getRevisions, saveRevision, deleteRevision, importRevisions, setCorrection, update, onChanged };
}

/** data/revisions.json, relative to the working directory (gitignored; created by the first save). */
export const REVISIONS_FILE = path.join(process.cwd(), 'data', 'revisions.json');

/** Creates data/ and an empty grades file on first start, as before. Called by the server at startup. */
export function ensureDataFile(filePath = REVISIONS_FILE): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  if (!fs.existsSync(filePath)) fs.writeFileSync(filePath, JSON.stringify([], null, 2), 'utf8');
}
