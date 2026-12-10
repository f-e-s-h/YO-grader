import fs from 'fs';
import path from 'path';
import { RevisionGradingResult } from '@contract/types';
import { canonicalizeSkill, inferTaskSkill, performanceFromScore } from '@domain/skills';

/**
 * Older grades may store skills as plain or non-canonical strings, or none at all: canonicalize
 * the tags, and infer one skill for an untagged task, so Skills can match tags exactly.
 */
function normalizeRevisionSkills(revisions: RevisionGradingResult[]): RevisionGradingResult[] {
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
      return { ...t, skills };
    });
    return { ...rev, tasks };
  });
}

/** True when both grades are for the same task of the same Valkolakki exam. */
function isSameValkolakkiTask(a: RevisionGradingResult, b: RevisionGradingResult): boolean {
  return (
    a.source === 'valkolakki' &&
    b.source === 'valkolakki' &&
    !!a.examKey &&
    a.examKey === b.examKey &&
    a.tasks[0]?.taskId === b.tasks[0]?.taskId
  );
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
  }

  /** Runs read-modify-write steps one at a time, so two saves can't lose each other's grade. */
  function serialized<T>(step: () => Promise<T>): Promise<T> {
    const result = writeQueue.then(step, step);
    writeQueue = result.catch(() => {});
    return result;
  }

  async function getRevisions(): Promise<RevisionGradingResult[]> {
    const revisions = normalizeRevisionSkills(await readRaw());
    return revisions.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  /**
   * Saves a grade as the newest one. A Valkolakki grade replaces any earlier grade for the same
   * task, so re-grading a task ("Arvioi uudelleen") doesn't count the same answer twice in Skills.
   */
  function saveRevision(revision: RevisionGradingResult): Promise<RevisionGradingResult> {
    return serialized(async () => {
      const revisions = (await getRevisions()).filter(
        (r) => r.id !== revision.id && !isSameValkolakkiTask(r, revision)
      );
      revisions.unshift(revision);
      await writeAtomically(revisions);
      return revision;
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

  return { getRevisions, saveRevision, deleteRevision };
}

/** data/revisions.json, relative to the working directory (gitignored; created by the first save). */
export const REVISIONS_FILE = path.join(process.cwd(), 'data', 'revisions.json');

const defaultStore = createRevisionStore(REVISIONS_FILE);
export const getRevisions = defaultStore.getRevisions;
export const saveRevision = defaultStore.saveRevision;
export const deleteRevision = defaultStore.deleteRevision;

/** Creates data/ and an empty grades file on first start, as before. Called by the server at startup. */
export function ensureDataFile(filePath = REVISIONS_FILE): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  if (!fs.existsSync(filePath)) fs.writeFileSync(filePath, JSON.stringify([], null, 2), 'utf8');
}
