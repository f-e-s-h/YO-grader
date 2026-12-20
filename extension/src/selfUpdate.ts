/**
 * T11: the portable YO Grader updates the extension's files on disk, but Chrome keeps running the old ones until the
 * extension reloads. The background worker asks `GET /api/health` for `extensionVersion` (the version on disk) and,
 * when it is newer than the running one, calls `chrome.runtime.reload()`, which re-reads an unpacked extension's
 * files.
 *
 * - It waits while an answer is being graded (a reload would stop the polling).
 * - It reloads at most once per version. If the version is still older after that, Chrome loads the extension from
 *   another folder (an old copy), and the Options page says how to fix it.
 */
import type { HealthResponse } from '@contract/types';
import { isNewerVersion } from '@domain/version';

/** How often the worker asks; health is a tiny local request. */
export const CHECK_INTERVAL_MS = 2 * 60 * 1000;
/** No reload within this long after the last grading request. */
export const QUIET_MS = 60 * 1000;

export type ReloadDecision = 'none' | 'reload' | 'wait' | 'stuck';

/** Kept in `chrome.storage.local` under `selfUpdate`. */
export interface SelfUpdateState {
  lastCheckAt?: number;
  /** The disk version the extension already reloaded for. */
  reloadedFor?: string;
  /** Still older after reloading: the extension runs from another folder. */
  stuck?: { running: string; onDisk: string };
}

export function decideReload(input: {
  running: string;
  onDisk?: string;
  reloadedFor?: string;
  lastGradingAt?: number;
  now: number;
}): ReloadDecision {
  if (!input.onDisk || !isNewerVersion(input.onDisk, input.running)) return 'none';
  if (input.reloadedFor === input.onDisk) return 'stuck';
  if (input.lastGradingAt !== undefined && input.now - input.lastGradingAt < QUIET_MS) return 'wait';
  return 'reload';
}

export interface SelfUpdateDeps {
  running: string;
  now(): number;
  fetchHealth(): Promise<Partial<HealthResponse> | null>;
  getState(): Promise<SelfUpdateState>;
  setState(state: SelfUpdateState): Promise<void>;
  reload(): void;
  lastGradingAt(): number | undefined;
}

/** Asks the server at most every `CHECK_INTERVAL_MS` and reloads when the files on disk are newer. */
export async function checkForUpdatedFiles(deps: SelfUpdateDeps): Promise<ReloadDecision | 'skipped'> {
  const state = await deps.getState();
  const now = deps.now();
  if (state.lastCheckAt !== undefined && now - state.lastCheckAt < CHECK_INTERVAL_MS) return 'skipped';
  const health = await deps.fetchHealth().catch(() => null);
  if (!health) return 'none';
  const onDisk = typeof health.extensionVersion === 'string' ? health.extensionVersion : undefined;
  const decision = decideReload({
    running: deps.running,
    onDisk,
    reloadedFor: state.reloadedFor,
    lastGradingAt: deps.lastGradingAt(),
    now,
  });
  const next: SelfUpdateState = { ...state, lastCheckAt: now };
  if (decision === 'wait') next.lastCheckAt = state.lastCheckAt; // ask again at the next chance
  if (decision === 'stuck') next.stuck = { running: deps.running, onDisk: onDisk! };
  if (decision === 'none' || decision === 'reload') delete next.stuck;
  if (decision === 'reload') next.reloadedFor = onDisk;
  await deps.setState(next);
  if (decision === 'reload') deps.reload();
  return decision;
}
