import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  RevisionGradingResult,
  SyncChangeCounts,
  SyncDeletion,
  SyncDevice,
  SyncFile,
  SyncFolderCandidate,
  SyncStatus,
} from '@contract/types';
import { gradeLabel, revisionProblem } from '../revisionCheck';
import type { RevisionStore } from '../storage';
import { cachedDetection, detectSyncFolders } from './detect';
import { mergeRevisions, neededDeletions } from './merge';

/** data/sync.json: this computer's sync settings and the grades it deleted. */
export const SYNC_STATE_FILE = path.join(process.cwd(), 'data', 'sync.json');

/** The folder created inside the chosen drive folder. */
export const SYNC_FOLDER_NAME = 'YO Grader';
const FILE_SUFFIX = '.yograder-sync.json';

const README = `YO Grader -synkronointi / YO Grader sync

Tämän kansion tiedostot ovat YO Graderin arvioita, yksi tiedosto kutakin tietokonetta kohti. YO Grader lukee ja
kirjoittaa ne itse: älä muokkaa niitä. Synkronoinnin saa pois päältä YO Graderin Asetukset-sivulta.

The files in this folder hold YO Grader's grades, one file per computer. YO Grader reads and writes them itself:
don't edit them. Turn sync off on YO Grader's Setup page.
`;

interface SyncState {
  deviceId: string;
  deviceName: string;
  /** The sync folder (…\\YO Grader) while sync is on. */
  folder?: string;
  /** Grades deleted on this computer. */
  deleted: SyncDeletion[];
}

/** A problem the person can fix (a missing or read-only folder): shown as-is, a 400 from the routes. */
export class SyncError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SyncError';
  }
}

export interface SyncServiceOptions {
  stateFile?: string;
  /** Folders to suggest; Google Drive detection by default. */
  detect?: () => SyncFolderCandidate[] | Promise<SyncFolderCandidate[]>;
  hostname?: string;
  appVersion?: string;
  /** Wait after a local change before writing this computer's file. */
  pushDelayMs?: number;
  /** How often to look for changes from the other computers. */
  pollMs?: number;
  log?: (line: string) => void;
}

export interface SyncService {
  status(): Promise<SyncStatus>;
  /** Turns sync on through `folder` (the drive folder, or its `YO Grader` folder) and syncs once. */
  enable(folder: string): Promise<SyncStatus>;
  /** Turns sync off. The files in the drive stay. */
  disable(): Promise<SyncStatus>;
  /** Pulls the other computers' grades and writes this computer's file. */
  syncNow(): Promise<SyncStatus>;
  /** A grade was saved, imported or deleted here: write this computer's file soon. */
  localChanged(): void;
  /** Remembers a deleted grade, so the other computers delete it too. */
  recordDeletion(grade: RevisionGradingResult): Promise<void>;
  /** Grades brought back by an import: forget this computer's deletions of them. */
  forgetDeletions(ids: string[]): Promise<void>;
  /** Writes a pending change now (tests, shutdown). */
  flush(): Promise<void>;
  /** First sync, then a look for changes every `pollMs`. */
  start(): void;
  stop(): void;
  /** One line for the startup log. */
  describe(): Promise<string>;
}

const safeName = (name: string) => name.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'computer';

async function writeFileAtomic(file: string, content: string) {
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fs.promises.writeFile(temp, content, 'utf8');
    await fs.promises.rename(temp, file);
  } catch (error) {
    await fs.promises.rm(temp, { force: true }).catch(() => {});
    throw error;
  }
}

/** How many skipped grades one warning names; the rest are only counted. */
const MAX_NAMED_SKIPS = 5;

/**
 * L12: the grades of another computer's file that pass the import check, and a warning naming the ones that don't (a
 * corrupted or hand-edited file), so a broken grade never reaches this computer's grades.
 */
function usableRevisions(
  revisions: unknown[],
  fileName: string
): { usable: RevisionGradingResult[]; warning?: string } {
  const usable: RevisionGradingResult[] = [];
  const skipped: string[] = [];
  revisions.forEach((r, i) => {
    const problem = revisionProblem(r);
    if (problem) skipped.push(`${gradeLabel(r, i)} ${problem}`);
    else usable.push(r as RevisionGradingResult);
  });
  if (skipped.length === 0) return { usable };
  const more = skipped.length - MAX_NAMED_SKIPS;
  const named = skipped.slice(0, MAX_NAMED_SKIPS).join('; ') + (more > 0 ? `; and ${more} more` : '');
  const count = skipped.length === 1 ? '1 broken grade' : `${skipped.length} broken grades`;
  return { usable, warning: `Skipped ${count} in ${fileName}: ${named}.` };
}

async function isDir(p: string): Promise<boolean> {
  try {
    return (await fs.promises.stat(p)).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Sync through a folder that a drive app (Google Drive for desktop) copies between computers. Each computer writes
 * only its own file, `<name>_<id>.yograder-sync.json`, with all its grades and the ids it deleted, and merges the
 * other computers' files into its own grades (`mergeRevisions`). Pull: at start, every `pollMs` when a file changed,
 * and on `syncNow`. Push: `pushDelayMs` after a local change, and after a pull that changed something.
 */
export function createSyncService(store: RevisionStore, options: SyncServiceOptions = {}): SyncService {
  const stateFile = options.stateFile ?? SYNC_STATE_FILE;
  const detect = cachedDetection(options.detect ?? (() => detectSyncFolders()));
  const pushDelayMs = options.pushDelayMs ?? 2000;
  const pollMs = options.pollMs ?? 60_000;
  const log = options.log ?? ((line: string) => console.log(line));

  let state: SyncState | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  let pushTimer: NodeJS.Timeout | null = null;
  let pollTimer: NodeJS.Timeout | null = null;
  let pushPending = false;
  let lastSignature = '';
  let lastSyncAt: string | undefined;
  let lastResult: SyncChangeCounts | undefined;
  let lastError: string | undefined;
  let warnings: string[] = [];
  let devices: SyncDevice[] = [];

  /** One sync step at a time: a pull and a push never overlap. */
  function serialized<T>(step: () => Promise<T>): Promise<T> {
    const result = queue.then(step, step);
    queue = result.catch(() => {});
    return result;
  }

  async function loadState(): Promise<SyncState> {
    if (state) return state;
    let saved: Partial<SyncState> = {};
    try {
      saved = JSON.parse(await fs.promises.readFile(stateFile, 'utf8'));
    } catch (error: any) {
      if (error?.code !== 'ENOENT') log(`Sync: ${stateFile} is unreadable (${error.message}); starting fresh.`);
    }
    state = {
      deviceId:
        typeof saved.deviceId === 'string' && saved.deviceId ? saved.deviceId : crypto.randomBytes(6).toString('hex'),
      deviceName: options.hostname ?? os.hostname(),
      folder: typeof saved.folder === 'string' && saved.folder ? saved.folder : undefined,
      deleted: Array.isArray(saved.deleted) ? saved.deleted.filter((d) => d && typeof d.id === 'string') : [],
    };
    return state;
  }

  async function saveState() {
    const s = await loadState();
    await fs.promises.mkdir(path.dirname(stateFile), { recursive: true });
    await writeFileAtomic(stateFile, JSON.stringify(s, null, 2));
  }

  const ownFileName = (s: SyncState) => `${safeName(s.deviceName)}_${s.deviceId.slice(0, 8)}${FILE_SUFFIX}`;
  const isOwnFile = (s: SyncState, name: string) => name.endsWith(`_${s.deviceId.slice(0, 8)}${FILE_SUFFIX}`);

  /** The other computers' sync files, with a signature that changes when any of them changes. */
  async function remoteFiles(s: SyncState) {
    const names = (await fs.promises.readdir(s.folder!))
      .filter((n) => n.endsWith(FILE_SUFFIX) && !isOwnFile(s, n))
      .sort();
    const entries: { name: string; file: string; mtimeMs: number; size: number }[] = [];
    for (const name of names) {
      const file = path.join(s.folder!, name);
      try {
        const stat = await fs.promises.stat(file);
        entries.push({ name, file, mtimeMs: stat.mtimeMs, size: stat.size });
      } catch {
        // Gone between readdir and stat: skip it.
      }
    }
    return { entries, signature: entries.map((e) => `${e.name}:${e.mtimeMs}:${e.size}`).join('|') };
  }

  async function push(s: SyncState) {
    const revisions = await store.getRevisions();
    const file: SyncFile = {
      format: 1,
      deviceId: s.deviceId,
      deviceName: s.deviceName,
      appVersion: options.appVersion,
      updatedAt: new Date().toISOString(),
      revisions,
      deleted: s.deleted,
    };
    const own = ownFileName(s);
    await writeFileAtomic(path.join(s.folder!, own), JSON.stringify(file));
    // This computer's file under an old name (its name changed) would bring back what it has deleted since.
    for (const name of await fs.promises.readdir(s.folder!)) {
      if (name !== own && isOwnFile(s, name)) await fs.promises.rm(path.join(s.folder!, name), { force: true });
    }
    pushPending = false;
    return file;
  }

  /** Pull (when forced or something changed), then push when needed. Errors land in `lastError`. */
  async function run(force: boolean): Promise<void> {
    const s = await loadState();
    if (!s.folder) return;
    try {
      if (!(await isDir(s.folder))) {
        throw new SyncError(`The sync folder is not available: ${s.folder}. Is Google Drive running and signed in?`);
      }
      const { entries, signature } = await remoteFiles(s);
      const ownExists = fs.existsSync(path.join(s.folder, ownFileName(s)));
      if (!force && signature === lastSignature && !pushPending && ownExists) return;

      const nextWarnings: string[] = [];
      const remoteRevisions: RevisionGradingResult[] = [];
      const deletions: SyncDeletion[] = [...s.deleted];
      const others: SyncDevice[] = [];
      const otherFiles: Pick<SyncFile, 'updatedAt' | 'revisions'>[] = [];
      for (const entry of entries) {
        let parsed: SyncFile;
        try {
          parsed = JSON.parse(await fs.promises.readFile(entry.file, 'utf8'));
          if (parsed?.format !== 1 || !Array.isArray(parsed.revisions)) throw new Error('not a YO Grader sync file');
        } catch (error: any) {
          nextWarnings.push(`Could not read ${entry.name} yet (${error.message}). It is tried again in a minute.`);
          continue;
        }
        if (parsed.deviceId === s.deviceId) continue;
        const { usable, warning } = usableRevisions(parsed.revisions, entry.name);
        if (warning) nextWarnings.push(warning);
        remoteRevisions.push(...usable);
        if (Array.isArray(parsed.deleted))
          deletions.push(...parsed.deleted.filter((d) => d && typeof d.id === 'string'));
        otherFiles.push({ updatedAt: String(parsed.updatedAt), revisions: parsed.revisions.filter(Boolean) });
        others.push({
          name: String(parsed.deviceName || entry.name),
          updatedAt: String(parsed.updatedAt || new Date(entry.mtimeMs).toISOString()),
          revisionCount: parsed.revisions.length,
          current: false,
        });
      }

      let counts: SyncChangeCounts = { added: 0, updated: 0, removed: 0 };
      await store.update((local) => {
        const merged = mergeRevisions(local, remoteRevisions, deletions);
        counts = merged.counts;
        return merged.changed ? merged.revisions : null;
      });
      const changed = counts.added + counts.updated + counts.removed > 0;
      // L17: only when every file could be read, so nothing is decided without knowing what another computer holds.
      if (nextWarnings.length === 0) {
        const needed = neededDeletions(s.deleted, otherFiles, Date.now());
        if (needed.length < s.deleted.length) {
          s.deleted = needed;
          await saveState();
        }
      }
      const ownFile = changed || pushPending || !ownExists || force ? await push(s) : null;

      const localCount = ownFile ? ownFile.revisions.length : (await store.getRevisions()).length;
      devices = [
        {
          name: s.deviceName,
          updatedAt: ownFile?.updatedAt ?? lastSyncAt ?? new Date().toISOString(),
          revisionCount: localCount,
          current: true,
        },
        ...others,
      ];
      lastSignature = signature;
      lastSyncAt = new Date().toISOString();
      lastResult = counts;
      lastError = undefined;
      warnings = nextWarnings;
      if (changed)
        log(
          `Sync: +${counts.added} new, ${counts.updated} updated, ${counts.removed} removed from the other computer.`
        );
    } catch (error: any) {
      lastError = error instanceof SyncError ? error.message : `Sync failed: ${error?.message || error}`;
      log(`Sync: ${lastError}`);
    }
  }

  async function status(): Promise<SyncStatus> {
    const s = await loadState();
    return {
      enabled: !!s.folder,
      ...(s.folder ? { folder: s.folder } : {}),
      deviceName: s.deviceName,
      ...(s.folder && lastSyncAt ? { lastSyncAt } : {}),
      ...(s.folder && lastResult ? { lastResult } : {}),
      ...(s.folder && lastError ? { error: lastError } : {}),
      ...(s.folder && warnings.length ? { warnings } : {}),
      devices: s.folder ? devices : [],
      candidates: await detect(),
    };
  }

  const service: SyncService = {
    status,

    enable(folder) {
      return serialized(async () => {
        const input = String(folder ?? '')
          .trim()
          .replace(/^"(.*)"$/, '$1');
        if (!input) throw new SyncError('Choose a folder to sync through.');
        if (!path.isAbsolute(input))
          throw new SyncError(`Give the whole path of the folder, e.g. G:\\Oma Drive (got "${input}").`);
        if (!(await isDir(input))) throw new SyncError(`Folder not found: ${input}`);
        const target = path.basename(input) === SYNC_FOLDER_NAME ? input : path.join(input, SYNC_FOLDER_NAME);
        try {
          await fs.promises.mkdir(target, { recursive: true });
          await fs.promises.writeFile(path.join(target, 'LUE MINUT - README.txt'), README, 'utf8');
        } catch (error: any) {
          throw new SyncError(`Can't write to ${target}: ${error.message}`);
        }
        const s = await loadState();
        s.folder = target;
        await saveState();
        lastSignature = '';
        await run(true);
        if (pollTimer === null && started) schedulePoll();
        return status();
      });
    },

    disable() {
      return serialized(async () => {
        const s = await loadState();
        s.folder = undefined;
        await saveState();
        devices = [];
        lastSyncAt = undefined;
        lastResult = undefined;
        lastError = undefined;
        warnings = [];
        return status();
      });
    },

    syncNow() {
      return serialized(async () => {
        await run(true);
        return status();
      });
    },

    localChanged() {
      pushPending = true;
      if (pushTimer) clearTimeout(pushTimer);
      pushTimer = setTimeout(() => {
        pushTimer = null;
        serialized(() => run(false));
      }, pushDelayMs);
      pushTimer.unref?.();
    },

    async recordDeletion(grade) {
      await serialized(async () => {
        const s = await loadState();
        const task = grade.tasks?.[0];
        s.deleted = s.deleted.filter((d) => d.id !== grade.id);
        s.deleted.push({
          id: grade.id,
          deletedAt: new Date().toISOString(),
          ...(grade.source === 'valkolakki' && grade.examKey && task?.taskId
            ? { createdAt: grade.createdAt, examKey: grade.examKey, taskId: task.taskId }
            : {}),
        });
        await saveState();
      });
      service.localChanged();
    },

    async forgetDeletions(ids) {
      const s = await loadState();
      const forget = new Set(ids);
      if (!s.deleted.some((d) => forget.has(d.id))) return;
      await serialized(async () => {
        s.deleted = s.deleted.filter((d) => !forget.has(d.id));
        await saveState();
      });
    },

    async flush() {
      if (pushTimer) {
        clearTimeout(pushTimer);
        pushTimer = null;
      }
      await serialized(() => run(false));
    },

    start() {
      started = true;
      serialized(() => run(true));
      schedulePoll();
    },

    stop() {
      started = false;
      if (pollTimer) clearInterval(pollTimer);
      if (pushTimer) clearTimeout(pushTimer);
      pollTimer = pushTimer = null;
    },

    async describe() {
      const s = await loadState();
      if (s.folder) return `Sync: on, through ${s.folder} (this computer: ${s.deviceName}).`;
      const found = await detect();
      return found.length
        ? `Sync: off. Google Drive found at ${found[0].path}: turn sync on in the app's Setup page.`
        : 'Sync: off.';
    },
  };

  let started = false;
  function schedulePoll() {
    if (pollTimer) return;
    pollTimer = setInterval(() => {
      serialized(() => run(false));
    }, pollMs);
    pollTimer.unref?.();
  }

  return service;
}
