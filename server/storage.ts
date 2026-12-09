import fs from 'fs';
import path from 'path';
import { RevisionGradingResult } from '../src/types';
import { canonicalizeSkill, inferTaskSkill, performanceFromScore } from '../src/utils/skillMapping';

const DATA_DIR = path.join(process.cwd(), 'data');
const REVISIONS_FILE = path.join(DATA_DIR, 'revisions.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Ensure revisions file exists
if (!fs.existsSync(REVISIONS_FILE)) {
  fs.writeFileSync(REVISIONS_FILE, JSON.stringify([], null, 2), 'utf8');
}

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

export async function getRevisions(): Promise<RevisionGradingResult[]> {
  try {
    if (!fs.existsSync(REVISIONS_FILE)) {
      return [];
    }
    const content = fs.readFileSync(REVISIONS_FILE, 'utf8');
    const rawRevisions: RevisionGradingResult[] = JSON.parse(content || '[]');
    const revisions = normalizeRevisionSkills(rawRevisions);
    return revisions.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (error) {
    console.error('Error reading revisions file:', error);
    return [];
  }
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
 * Saves a grade as the newest one. A Valkolakki grade replaces any earlier grade for the same
 * task, so re-grading a task ("Arvioi uudelleen") doesn't count the same answer twice in Skills.
 */
export async function saveRevision(revision: RevisionGradingResult): Promise<RevisionGradingResult> {
  try {
    const revisions = (await getRevisions()).filter((r) => r.id !== revision.id && !isSameValkolakkiTask(r, revision));
    revisions.unshift(revision);
    fs.writeFileSync(REVISIONS_FILE, JSON.stringify(revisions, null, 2), 'utf8');
    return revision;
  } catch (error) {
    console.error('Error saving revision to storage:', error);
    throw new Error('Failed to save revision to storage');
  }
}

export async function deleteRevision(id: string): Promise<boolean> {
  try {
    const revisions = await getRevisions();
    const filtered = revisions.filter((r) => r.id !== id);
    if (filtered.length === revisions.length) {
      return false;
    }
    fs.writeFileSync(REVISIONS_FILE, JSON.stringify(filtered, null, 2), 'utf8');
    return true;
  } catch (error) {
    console.error('Error deleting revision:', error);
    return false;
  }
}
