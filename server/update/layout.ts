/**
 * T11: the folders of a portable install and the small JSON files the updater keeps. No Express and no other server
 * code here: `launcher.ts` bundles this file into `app/launcher.cjs`, which must stay small and stable.
 *
 *   <root>/                      the "YO Grader" folder the student extracted
 *     Start YO Grader.bat        never changed by an update (cmd reads a .bat while it runs)
 *     runtime/node.exe           changed only when a release has another Node.js
 *     app/                       server.cjs, launcher.cjs, install.json, dist/, prompts/; data/ and .env are the
 *                                student's and are never written
 *     extension/
 *     update/
 *       staged/  staged.json     a downloaded, checked update (staged.json is written last)
 *       previous/ previous.json  the version before the last update, for rollback
 *       state.json               justUpdated, rolledBack, firstBoot, badVersions
 *       settings.json            autoInstallFixes
 *       request.json             what the server asked the launcher to do at restart (rollback)
 *       trash/                   old files that couldn't be deleted yet (a running node.exe)
 *       launcher.lock            the pid of the running launcher
 */
import fs from 'node:fs';
import path from 'node:path';
import type { InstallKind, UpdateKind } from '@contract/types';

/** The server's exit code that asks the launcher to restart it (and install a staged update or roll back). */
export const RESTART_EXIT_CODE = 75;

/** The server's exit code when port 3000 is taken: not a broken update, so the launcher doesn't roll back. */
export const ADDRESS_IN_USE_EXIT_CODE = 98;

/** `app/install.json`, written by `tools/build-portable.mjs`. A git checkout has none. */
export interface InstallInfo {
  kind: InstallKind;
  version: string;
  /** `owner/name` on GitHub, where releases come from. */
  repo?: string;
  /** The Node.js version in `runtime/node.exe`. */
  node?: string;
  commit?: string;
  builtAt?: string;
}

/** `update/staged.json`. */
export interface StagedInfo {
  version: string;
  kind: UpdateKind;
  /** Install at the next start without a click: fixes (when allowed), or after the Update button. */
  appliesOnStart: boolean;
  /** The version that staged it. */
  from: string;
  stagedAt: string;
}

/** `update/state.json`. */
export interface UpdaterState {
  justUpdated?: { from: string; to: string };
  rolledBack?: { from: string; to: string; at: string };
  /** Set by an install until the new version has run for a while; a crash before that rolls back. */
  firstBoot?: { version: string; from: string };
  /** Versions that didn't start or were rolled back by hand; never installed again automatically. */
  badVersions?: string[];
}

export interface UpdaterSettings {
  autoInstallFixes: boolean;
}

/** `update/request.json`. */
export interface LauncherRequest {
  action: 'rollback';
}

export const DEFAULT_SETTINGS: UpdaterSettings = { autoInstallFixes: true };

export interface UpdatePaths {
  root: string;
  app: string;
  update: string;
  staged: string;
  stagedInfo: string;
  previous: string;
  previousInfo: string;
  state: string;
  settings: string;
  request: string;
  trash: string;
  lock: string;
}

export function updatePaths(root: string): UpdatePaths {
  const update = path.join(root, 'update');
  return {
    root,
    app: path.join(root, 'app'),
    update,
    staged: path.join(update, 'staged'),
    stagedInfo: path.join(update, 'staged.json'),
    previous: path.join(update, 'previous'),
    previousInfo: path.join(update, 'previous.json'),
    state: path.join(update, 'state.json'),
    settings: path.join(update, 'settings.json'),
    request: path.join(update, 'request.json'),
    trash: path.join(update, 'trash'),
    lock: path.join(update, 'launcher.lock'),
  };
}

/** Reads a JSON file; undefined when it is missing or unreadable (a half-written file is treated as missing). */
export function readJson<T>(file: string): T | undefined {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return undefined;
  }
}

/** Writes JSON through a temporary file and a rename, so a reader never sees half a file. */
export function writeJsonAtomic(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n');
  fs.renameSync(tmp, file);
}

export function removeFile(file: string): void {
  fs.rmSync(file, { force: true });
}

export function readState(paths: UpdatePaths): UpdaterState {
  return readJson<UpdaterState>(paths.state) ?? {};
}

export function writeState(paths: UpdatePaths, state: UpdaterState): void {
  writeJsonAtomic(paths.state, state);
}

export function readSettings(paths: UpdatePaths): UpdaterSettings {
  const saved = readJson<Partial<UpdaterSettings>>(paths.settings);
  return {
    autoInstallFixes:
      typeof saved?.autoInstallFixes === 'boolean' ? saved.autoInstallFixes : DEFAULT_SETTINGS.autoInstallFixes,
  };
}

/** `app/install.json` of the install the app folder belongs to; a git checkout (no file) is `source`. */
export function readInstallInfo(appDir: string, fallbackVersion: string): InstallInfo {
  const info = readJson<Partial<InstallInfo>>(path.join(appDir, 'install.json'));
  if (info?.kind === 'portable' && typeof info.version === 'string') {
    return {
      kind: 'portable',
      version: info.version,
      repo: typeof info.repo === 'string' && /^[\w.-]+\/[\w.-]+$/.test(info.repo) ? info.repo : undefined,
      node: typeof info.node === 'string' ? info.node : undefined,
      commit: typeof info.commit === 'string' ? info.commit : undefined,
      builtAt: typeof info.builtAt === 'string' ? info.builtAt : undefined,
    };
  }
  return { kind: 'source', version: fallbackVersion };
}

// ---------------------------------------------------------------------------------------------------------------
// What an update may write
// ---------------------------------------------------------------------------------------------------------------

/** The folder every release zip holds everything in. */
export const ZIP_ROOT = 'YO Grader/';

const APP_FILE = /^app\/[A-Za-z0-9_][A-Za-z0-9_.-]*\.(cjs|txt|map)$/;
const APP_EXACT = new Set(['app/install.json', 'app/.env.example']);
const DIR_UNITS = ['app/dist', 'app/prompts', 'extension'];
const RUNTIME_FILES = new Set(['runtime/node.exe', 'runtime/LICENSE']);

/**
 * True when an update may write this path (relative to the install root, `/`-separated, already checked by
 * `safeRelativePath`). `app/.env`, `app/data/` and `Start YO Grader.bat` never are; `runtime/` only from the full zip.
 */
export function isAllowedTarget(rel: string, options: { includeRuntime: boolean }): boolean {
  if (APP_EXACT.has(rel) || APP_FILE.test(rel)) return true;
  if (DIR_UNITS.some((dir) => rel.startsWith(dir + '/'))) return true;
  return options.includeRuntime && RUNTIME_FILES.has(rel);
}

/**
 * The unit an allowed path is replaced as: `app/dist`, `app/prompts` and `extension` as whole folders, any other
 * path as its own file.
 */
export function unitOf(rel: string): string {
  return DIR_UNITS.find((dir) => rel.startsWith(dir + '/')) ?? rel;
}

/**
 * A zip entry name as a path relative to the install root, or null when it is unsafe: absolute, a drive letter,
 * backslashes, `.` or `..` segments, or outside `YO Grader/`. Folder entries (ending in `/`) give null too.
 */
export function safeRelativePath(entryName: string): string | null {
  if (!entryName.startsWith(ZIP_ROOT)) return null;
  const rel = entryName.slice(ZIP_ROOT.length);
  if (!rel || rel.endsWith('/') || rel.includes('\\') || rel.includes('\0')) return null;
  if (rel.startsWith('/') || /^[A-Za-z]:/.test(rel)) return null;
  const segments = rel.split('/');
  if (segments.some((s) => s === '' || s === '.' || s === '..')) return null;
  return rel;
}
