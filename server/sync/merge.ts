import type { RevisionGradingResult, SyncChangeCounts, SyncDeletion } from '@contract/types';
import { carryAttempts, time } from '../storage';

export interface MergeResult {
  revisions: RevisionGradingResult[];
  counts: SyncChangeCounts;
  changed: boolean;
}

/** The Valkolakki task a grade belongs to, or null for grades that aren't one task of one exam. */
function taskKey(r: { source?: string; examKey?: string; taskId?: string }): string | null {
  return r.source === 'valkolakki' && r.examKey && r.taskId ? `${r.examKey}|${r.taskId}` : null;
}
const gradeTaskKey = (r: RevisionGradingResult) =>
  taskKey({ source: r.source, examKey: r.examKey, taskId: r.tasks?.[0]?.taskId });

/** True when a deletion covers this grade: its id, or an older grade of the same task that was folded into it. */
function isDeleted(r: RevisionGradingResult, byId: Set<string>, byTask: Map<string, number>): boolean {
  if (byId.has(r.id)) return true;
  const key = gradeTaskKey(r);
  const cutoff = key ? byTask.get(key) : undefined;
  return cutoff !== undefined && time(r.createdAt) <= cutoff;
}

/**
 * Merges other computers' grades into this computer's. Never drops a local grade except through a deletion. Rules:
 *
 * 1. Grades covered by a deletion (from any computer) are left out: the id itself, and for a Valkolakki grade also
 *    older grades of the same task, which were folded into its attempts where it was deleted.
 * 2. Same id: the newer `createdAt` wins; on a tie the local one stays.
 * 3. Same Valkolakki task with different ids (regraded on the other computer): the newest grade stays and the older
 *    ones fold into its `attempts`, as `saveRevision` does on one computer.
 *
 * Merging the same input twice changes nothing the second time.
 */
export function mergeRevisions(
  local: RevisionGradingResult[],
  remote: RevisionGradingResult[],
  deletions: SyncDeletion[]
): MergeResult {
  const deletedIds = new Set(deletions.map((d) => d.id));
  const deletedTasks = new Map<string, number>();
  for (const d of deletions) {
    const key = taskKey({ source: 'valkolakki', examKey: d.examKey, taskId: d.taskId });
    if (key && d.createdAt) deletedTasks.set(key, Math.max(deletedTasks.get(key) ?? 0, time(d.createdAt)));
  }
  const keep = (r: RevisionGradingResult) => r?.id && !isDeleted(r, deletedIds, deletedTasks);

  // Rule 2: one grade per id.
  const byId = new Map<string, RevisionGradingResult>();
  for (const r of local) if (keep(r)) byId.set(r.id, r);
  for (const r of remote) {
    if (!keep(r)) continue;
    const current = byId.get(r.id);
    if (!current || time(r.createdAt) > time(current.createdAt)) byId.set(r.id, r);
  }

  // Rule 3: one grade per Valkolakki task; the rest become attempts of the newest.
  const localIds = new Set(local.map((r) => r.id));
  const groups = new Map<string, RevisionGradingResult[]>();
  const result: RevisionGradingResult[] = [];
  for (const r of byId.values()) {
    const key = gradeTaskKey(r);
    if (!key) result.push(r);
    else groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  for (const group of groups.values()) {
    if (group.length === 1) {
      result.push(group[0]);
      continue;
    }
    group.sort(
      (a, b) =>
        time(b.createdAt) - time(a.createdAt) ||
        Number(localIds.has(b.id)) - Number(localIds.has(a.id)) ||
        a.id.localeCompare(b.id)
    );
    const [newest, ...older] = group;
    result.push({ ...newest, attempts: carryAttempts(newest, older) });
  }
  result.sort((a, b) => time(b.createdAt) - time(a.createdAt));

  const before = new Map(local.map((r) => [r.id, JSON.stringify(r)]));
  const counts: SyncChangeCounts = { added: 0, updated: 0, removed: 0 };
  const after = new Set<string>();
  for (const r of result) {
    after.add(r.id);
    const previous = before.get(r.id);
    if (previous === undefined) counts.added++;
    else if (previous !== JSON.stringify(r)) counts.updated++;
  }
  for (const id of before.keys()) if (!after.has(id)) counts.removed++;
  return { revisions: result, counts, changed: counts.added + counts.updated + counts.removed > 0 };
}
