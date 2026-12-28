import type { RevisionGradingResult, SyncChangeCounts, SyncDeletion, SyncFile } from '@contract/types';
import { valkolakkiTaskKey } from '@domain/attempts';
import { carryAttempts, changedAt, time, uniqueAttempts } from '../storage';

export interface MergeResult {
  revisions: RevisionGradingResult[];
  counts: SyncChangeCounts;
  changed: boolean;
}

/** The Valkolakki task a deletion record belongs to, in the form `valkolakkiTaskKey` gives for the deleted grade. */
const deletionTaskKey = (d: SyncDeletion) => (d.examKey && d.taskId ? `${d.examKey}#${d.taskId}` : undefined);

/** True when a deletion covers this grade: its id, or an older grade of the same task that was folded into it. */
function isDeleted(r: RevisionGradingResult, byId: Set<string>, byTask: Map<string, number>): boolean {
  if (byId.has(r.id)) return true;
  const key = valkolakkiTaskKey(r);
  const cutoff = key ? byTask.get(key) : undefined;
  return cutoff !== undefined && time(r.createdAt) <= cutoff;
}

/** Rule 2 below. */
function newerCopy(local: RevisionGradingResult, remote: RevisionGradingResult): RevisionGradingResult {
  const [winner, other] = changedAt(remote) > changedAt(local) ? [remote, local] : [local, remote];
  const attempts = uniqueAttempts([...(winner.attempts ?? []), ...(other.attempts ?? [])]);
  return attempts.length > (winner.attempts?.length ?? 0) ? { ...winner, attempts } : winner;
}

/**
 * Merges other computers' grades into this computer's. Never drops a local grade except through a deletion. Rules:
 *
 * 1. Grades covered by a deletion (from any computer) are left out: the id itself, and for a Valkolakki grade also
 *    older grades of the same task, which were folded into its attempts where it was deleted.
 * 2. Same id: the copy that changed last wins (`updatedAt`, set by a correction, else `createdAt`); on a tie the local
 *    one stays. The other copy's earlier attempts are kept: a correction made before a sync mustn't drop them.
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
    const key = deletionTaskKey(d);
    if (key && d.createdAt) deletedTasks.set(key, Math.max(deletedTasks.get(key) ?? 0, time(d.createdAt)));
  }
  const keep = (r: RevisionGradingResult) => r?.id && !isDeleted(r, deletedIds, deletedTasks);

  // Rule 2: one grade per id.
  const byId = new Map<string, RevisionGradingResult>();
  for (const r of local) if (keep(r)) byId.set(r.id, r);
  for (const r of remote) {
    if (!keep(r)) continue;
    const current = byId.get(r.id);
    byId.set(r.id, current ? newerCopy(current, r) : r);
  }

  // Rule 3: one grade per Valkolakki task; the rest become attempts of the newest.
  const localIds = new Set(local.map((r) => r.id));
  const groups = new Map<string, RevisionGradingResult[]>();
  const result: RevisionGradingResult[] = [];
  for (const r of byId.values()) {
    const key = valkolakkiTaskKey(r);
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

/** L17: a deletion is remembered at least this long, for a computer that is rarely used or hasn't synced yet. */
export const KEEP_DELETIONS_DAYS = 90;

/**
 * L17: this computer's deletions without the ones that no longer do anything. A deletion is dropped only when it is over
 * `KEEP_DELETIONS_DAYS` old and every other computer's file is newer than it and has no grade it covers. The file's date
 * alone isn't enough: a computer can write its file before the deletion reaches it, and would bring the grade back.
 */
export function neededDeletions(
  deleted: SyncDeletion[],
  others: Pick<SyncFile, 'updatedAt' | 'revisions'>[],
  now: number
): SyncDeletion[] {
  const cutoff = now - KEEP_DELETIONS_DAYS * 24 * 60 * 60 * 1000;
  return deleted.filter((d) => {
    const at = Date.parse(d.deletedAt);
    if (!(at < cutoff)) return true;
    const key = deletionTaskKey(d);
    const ids = new Set([d.id]);
    const tasks = new Map(key && d.createdAt ? [[key, time(d.createdAt)]] : []);
    return others.some((file) => time(file.updatedAt) <= at || file.revisions.some((r) => isDeleted(r, ids, tasks)));
  });
}
