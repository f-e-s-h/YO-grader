/**
 * T11: installs a staged update and rolls it back. Run by the launcher while the server is stopped, so no file of
 * the app is in use, except `runtime/node.exe` (the launcher's own Node.js), which Windows lets us rename but not
 * delete. Never touches `app/.env`, `app/data/` or the .bat: only what `stageZip` put into `update/staged/`.
 *
 * `app/dist`, `app/prompts` and single files are swapped by renaming (fast; the old one goes to `update/previous/`).
 * `extension/` is copied file by file instead, so the folder Chrome has loaded never disappears.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  readJson,
  readState,
  unitOf,
  updatePaths,
  writeJsonAtomic,
  writeState,
  type InstallInfo,
  type StagedInfo,
  type UpdatePaths,
} from './layout';

export interface ApplyResult {
  ok: boolean;
  from?: string;
  to?: string;
  error?: string;
}

const RETRY_CODES = new Set(['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY']);
const MAX_BAD_VERSIONS = 20;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Renames, retrying for a few seconds when Windows says the file is busy (OneDrive, antivirus, Explorer). */
export async function renameWithRetry(from: string, to: string, tries = 6, firstDelayMs = 100): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (error: any) {
      if (attempt >= tries || !RETRY_CODES.has(error?.code)) throw error;
      await sleep(firstDelayMs * 2 ** (attempt - 1));
    }
  }
}

/** Every file under `dir`, as `/`-separated paths relative to it. */
function listFiles(dir: string, prefix = ''): string[] {
  if (!fs.existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...listFiles(path.join(dir, entry.name), rel));
    else files.push(rel);
  }
  return files;
}

/** The units (see `unitOf`) found in a staged or previous folder; `app/install.json` last. */
export function unitsIn(dir: string): string[] {
  const units = [...new Set(listFiles(dir).map(unitOf))];
  return units.sort(
    (a, b) => Number(a === 'app/install.json') - Number(b === 'app/install.json') || a.localeCompare(b)
  );
}

const join = (base: string, rel: string) => path.join(base, ...rel.split('/'));

/** Makes `dest` hold exactly what `src` holds, file by file, without removing `dest` itself. */
export function syncDir(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  const wanted = new Map(fs.readdirSync(src, { withFileTypes: true }).map((e) => [e.name, e.isDirectory()]));
  for (const entry of fs.readdirSync(dest, { withFileTypes: true })) {
    if (wanted.get(entry.name) !== entry.isDirectory()) {
      fs.rmSync(path.join(dest, entry.name), { recursive: true, force: true });
    }
  }
  for (const [name, isDir] of wanted) {
    if (isDir) syncDir(path.join(src, name), path.join(dest, name));
    else fs.copyFileSync(path.join(src, name), path.join(dest, name));
  }
}

/**
 * Deletes a file or folder. A file that can't be deleted (Windows: the running node.exe) is renamed into
 * `update/trash/` instead, and `emptyTrash` deletes it at a later start.
 */
export function removeTree(paths: UpdatePaths, target: string): void {
  if (!fs.existsSync(target)) return;
  const stat = fs.lstatSync(target);
  if (stat.isDirectory()) {
    for (const name of fs.readdirSync(target)) removeTree(paths, path.join(target, name));
    try {
      fs.rmdirSync(target);
    } catch {
      // A file inside went to the trash; the empty folder goes next time.
    }
    return;
  }
  try {
    fs.unlinkSync(target);
  } catch {
    fs.mkdirSync(paths.trash, { recursive: true });
    fs.renameSync(target, path.join(paths.trash, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`));
  }
}

/** Deletes what an earlier start couldn't. Errors are ignored: the files are tried again next time. */
export function emptyTrash(paths: UpdatePaths): void {
  if (!fs.existsSync(paths.trash)) return;
  for (const name of fs.readdirSync(paths.trash)) {
    try {
      fs.rmSync(path.join(paths.trash, name), { recursive: true, force: true });
    } catch {
      // Still in use.
    }
  }
}

function installedVersion(paths: UpdatePaths): string | undefined {
  return readJson<Partial<InstallInfo>>(path.join(paths.app, 'install.json'))?.version;
}

/**
 * Installs `update/staged/`. On any failure it undoes what it did, so the old version starts, and drops the staged
 * update (the server downloads it again). On success the old files are in `update/previous/` for rollback.
 */
export async function applyStaged(
  root: string,
  { rename = renameWithRetry }: { rename?: (from: string, to: string) => Promise<void> } = {}
): Promise<ApplyResult> {
  const paths = updatePaths(root);
  const staged = readJson<StagedInfo>(paths.stagedInfo);
  if (!staged || !fs.existsSync(paths.staged)) return { ok: false, error: 'No update is staged.' };
  const from = installedVersion(paths) ?? staged.from;
  const to = staged.version;

  removeTree(paths, paths.previous);
  fs.rmSync(paths.previousInfo, { force: true });

  const done: { unit: string; hadCurrent: boolean }[] = [];
  try {
    for (const unit of unitsIn(paths.staged)) {
      const current = join(root, unit);
      const stagedUnit = join(paths.staged, unit);
      const previous = join(paths.previous, unit);
      const hadCurrent = fs.existsSync(current);
      if (unit === 'extension') {
        if (hadCurrent) fs.cpSync(current, previous, { recursive: true });
        done.push({ unit, hadCurrent });
        syncDir(stagedUnit, current);
        continue;
      }
      if (hadCurrent) {
        fs.mkdirSync(path.dirname(previous), { recursive: true });
        await rename(current, previous);
      }
      fs.mkdirSync(path.dirname(current), { recursive: true });
      try {
        await rename(stagedUnit, current);
      } catch (error) {
        if (hadCurrent) fs.renameSync(previous, current);
        throw error;
      }
      done.push({ unit, hadCurrent });
    }
  } catch (error: any) {
    for (const { unit, hadCurrent } of done.reverse()) {
      const current = join(root, unit);
      const previous = join(paths.previous, unit);
      try {
        if (unit === 'extension') {
          if (hadCurrent) syncDir(previous, current);
        } else {
          removeTree(paths, current);
          if (hadCurrent) fs.renameSync(previous, current);
        }
      } catch (undoError: any) {
        console.error(`[updater] Couldn't restore ${unit}: ${undoError?.message || undoError}`);
      }
    }
    removeTree(paths, paths.staged);
    fs.rmSync(paths.stagedInfo, { force: true });
    removeTree(paths, paths.previous);
    return { ok: false, from, to, error: error?.message || String(error) };
  }

  writeJsonAtomic(paths.previousInfo, { version: from });
  fs.rmSync(paths.stagedInfo, { force: true });
  removeTree(paths, paths.staged);
  const state = readState(paths);
  state.justUpdated = { from, to };
  state.firstBoot = { version: to, from };
  delete state.rolledBack;
  writeState(paths, state);
  return { ok: true, from, to };
}

/**
 * Puts `update/previous/` back and marks the version it replaces as bad, so it is never installed again by itself.
 * `crash`: the new version stopped right after the update; `manual`: "Go back" on the Setup page.
 */
export async function rollback(root: string, options: { now?: () => Date } = {}): Promise<ApplyResult> {
  const paths = updatePaths(root);
  const previousInfo = readJson<{ version?: string }>(paths.previousInfo);
  if (!previousInfo?.version || !fs.existsSync(paths.previous)) {
    return { ok: false, error: 'There is no previous version to go back to.' };
  }
  const from = installedVersion(paths) ?? '?';
  const to = previousInfo.version;
  try {
    for (const unit of unitsIn(paths.previous)) {
      const current = join(root, unit);
      const previous = join(paths.previous, unit);
      if (unit === 'extension') {
        syncDir(previous, current);
        continue;
      }
      removeTree(paths, current);
      fs.mkdirSync(path.dirname(current), { recursive: true });
      await renameWithRetry(previous, current);
    }
  } catch (error: any) {
    return { ok: false, from, to, error: error?.message || String(error) };
  }

  removeTree(paths, paths.previous);
  fs.rmSync(paths.previousInfo, { force: true });
  const state = readState(paths);
  const bad = new Set(state.badVersions ?? []);
  bad.delete(from);
  state.badVersions = [...bad, from].slice(-MAX_BAD_VERSIONS);
  state.rolledBack = { from, to, at: (options.now?.() ?? new Date()).toISOString() };
  delete state.firstBoot;
  delete state.justUpdated;
  writeState(paths, state);
  return { ok: true, from, to };
}
