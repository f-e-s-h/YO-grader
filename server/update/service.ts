/**
 * T11: the server half of the self-update. Checks `latest.json` on GitHub 30 s after start and then every 6 hours,
 * downloads and stages a newer release in the background, and answers the routes in `routes/update.ts`.
 *
 * - A fix (same major and minor) is staged with `appliesOnStart` when "Install fixes automatically" is on, so the
 *   launcher installs it at the next start without a click.
 * - A feature update is staged without it, so the Update button installs it at once.
 * - A version that didn't start (or was rolled back by hand) is never staged again; a newer one is.
 *
 * Only a portable install (`app/install.json` says `portable`) does any of this. A git checkout reports
 * `installKind: 'source'` and never downloads or writes anything.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { AvailableRelease, UpdateKind, UpdateStatus } from '@contract/types';
import { isNewerVersion, updateKind } from '@domain/version';
import { downloadVerified, fetchManifest, githubOnly, type FetchLike, type UrlPolicy } from './download';
import {
  readJson,
  readSettings,
  readState,
  updatePaths,
  writeJsonAtomic,
  writeState,
  type InstallInfo,
  type LauncherRequest,
  type StagedInfo,
} from './layout';
import { stageZip } from './unpack';

export const FIRST_CHECK_DELAY_MS = 30_000;
export const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 5 * 60 * 1000;

/** A request the student can fix or that doesn't apply (a 400). */
export class UpdateError extends Error {}

export interface UpdateServiceOptions {
  /** The app folder (`app/`, the server's working folder); the install root is the folder above it. */
  appDir: string;
  install: InstallInfo;
  /** The running version. */
  currentVersion: string;
  /** False with `UPDATE_CHECK=off` in `.env`. */
  checkEnabled?: boolean;
  /** True when the launcher started the server, so it can restart it. */
  hasLauncher?: boolean;
  fetch?: FetchLike;
  allowUrl?: UrlPolicy;
  /** `https://github.com/<repo>/releases` by default. */
  releasesBase?: string;
  timeoutMs?: number;
  now?: () => Date;
  log?: (line: string) => void;
  firstCheckDelayMs?: number;
  checkIntervalMs?: number;
}

export interface UpdateService {
  readonly installKind: InstallKind;
  /** True when Update now and Go back can restart the server (portable, started by the launcher). */
  readonly canRestart: boolean;
  status(): UpdateStatus;
  /** Reads `latest.json`; a download it starts goes on in the background unless `wait`. */
  check(options?: { wait?: boolean }): Promise<UpdateStatus>;
  /** Marks the staged update (downloading it first if needed) to install at the restart that follows. */
  prepareInstall(): Promise<UpdateStatus>;
  /** Asks the launcher to put the previous version back at the restart that follows. */
  prepareRollback(): UpdateStatus;
  setSettings(body: unknown): UpdateStatus;
  /** Clears `justUpdated` and `rolledBack` once the app has shown them. */
  acknowledge(): UpdateStatus;
  /** `extension/manifest.json`'s version on disk (portable only). */
  extensionVersion(): string | undefined;
  start(): void;
  stop(): void;
}

type InstallKind = InstallInfo['kind'];

export function createUpdateService(options: UpdateServiceOptions): UpdateService {
  const root = path.resolve(options.appDir, '..');
  const paths = updatePaths(root);
  const portable = options.install.kind === 'portable';
  const repo = options.install.repo ?? 'f-e-s-h/yo-grader';
  const releasesBase = (options.releasesBase ?? `https://github.com/${repo}/releases`).replace(/\/+$/, '');
  const current = options.currentVersion;
  const checkEnabled = portable && options.checkEnabled !== false;
  const now = options.now ?? (() => new Date());
  const log = options.log ?? ((line: string) => console.log(line));
  const request = {
    fetch: options.fetch ?? ((url: string, init?: RequestInit) => fetch(url, init)),
    allowUrl: options.allowUrl ?? githubOnly,
    timeoutMs: options.timeoutMs ?? REQUEST_TIMEOUT_MS,
  };

  let phase: 'idle' | 'checking' | 'downloading' | 'error' = 'idle';
  let latest: AvailableRelease | undefined;
  let lastCheckedAt: string | undefined;
  let error: string | undefined;
  let checking: Promise<void> | undefined;
  let downloading: Promise<void> | undefined;
  const timers: NodeJS.Timeout[] = [];

  const releaseUrl = (version: string) => `${releasesBase}/tag/v${version}`;

  function readStaged(): StagedInfo | undefined {
    if (!portable) return undefined;
    const staged = readJson<StagedInfo>(paths.stagedInfo);
    return staged && isNewerVersion(staged.version, current) ? staged : undefined;
  }

  function status(): UpdateStatus {
    const settings = portable ? readSettings(paths) : { autoInstallFixes: true };
    const base: UpdateStatus = {
      current,
      installKind: options.install.kind,
      state: 'idle',
      autoInstallFixes: settings.autoInstallFixes,
      checkEnabled,
    };
    if (!portable) return base;
    const staged = readStaged();
    const state = readState(paths);
    const previous = readJson<{ version?: string }>(paths.previousInfo)?.version;
    const shownLatest =
      latest && isNewerVersion(latest.version, current)
        ? latest
        : staged
          ? { version: staged.version, kind: staged.kind, url: releaseUrl(staged.version) }
          : undefined;
    return {
      ...base,
      state: phase === 'checking' || phase === 'downloading' ? phase : staged ? 'staged' : phase,
      latest: shownLatest,
      staged: staged && { version: staged.version, kind: staged.kind, appliesOnStart: staged.appliesOnStart },
      lastCheckedAt,
      error: phase === 'error' ? error : undefined,
      releasesUrl: releasesBase,
      previous,
      justUpdated: state.justUpdated,
      rolledBack: state.rolledBack,
    };
  }

  function startDownload(version: string, kind: UpdateKind, manifest: Awaited<ReturnType<typeof fetchManifest>>) {
    phase = 'downloading';
    const needRuntime = Boolean(options.install.node) && manifest.node !== options.install.node;
    const file = needRuntime ? manifest.full : manifest.update;
    downloading = (async () => {
      try {
        log(`[YO Grader] Downloading update ${version} (${(file.size / 1e6).toFixed(1)} MB)…`);
        const data = await downloadVerified(`${releasesBase}/download/v${version}/${file.file}`, file, request);
        const autoInstallFixes = readSettings(paths).autoInstallFixes;
        stageZip(data, {
          root,
          version,
          kind,
          appliesOnStart: kind === 'fix' && autoInstallFixes,
          from: current,
          includeRuntime: needRuntime,
          now,
        });
        phase = 'idle';
        error = undefined;
        log(
          kind === 'fix' && autoInstallFixes
            ? `[YO Grader] Fix ${version} is ready; it installs the next time YO Grader starts.`
            : `[YO Grader] Update ${version} is ready; install it from the YO Grader page.`
        );
      } catch (failure: any) {
        phase = 'error';
        error = failure?.message || String(failure);
        log(`[YO Grader] The update couldn't be downloaded: ${error}`);
      } finally {
        downloading = undefined;
      }
    })();
  }

  async function runCheck(): Promise<void> {
    phase = 'checking';
    try {
      const manifest = await fetchManifest(`${releasesBase}/latest/download/latest.json`, request);
      lastCheckedAt = now().toISOString();
      const kind = updateKind(current, manifest.version);
      const bad = readState(paths).badVersions ?? [];
      if (kind === 'none' || bad.includes(manifest.version)) {
        latest = undefined;
        phase = 'idle';
        return;
      }
      latest = {
        version: manifest.version,
        kind,
        notes: manifest.notes,
        publishedAt: manifest.publishedAt || undefined,
        url: releaseUrl(manifest.version),
      };
      if (readStaged()?.version === manifest.version) {
        phase = 'idle';
        return;
      }
      startDownload(manifest.version, kind, manifest);
    } catch (failure: any) {
      lastCheckedAt = now().toISOString();
      phase = 'error';
      error = failure?.message || String(failure);
      log(`[YO Grader] Update check failed: ${error}`);
    }
  }

  async function check({ wait = false }: { wait?: boolean } = {}): Promise<UpdateStatus> {
    if (!checkEnabled) return status();
    if (!checking && !downloading) {
      checking = runCheck().finally(() => (checking = undefined));
    }
    await checking;
    if (wait && downloading) await downloading;
    return status();
  }

  function requireRestartable(): void {
    if (!portable) throw new UpdateError('This copy runs from source: update it with git pull and npm install.');
    if (!options.hasLauncher) {
      throw new UpdateError('Start YO Grader with "Start YO Grader.bat" to update it from the app.');
    }
  }

  async function prepareInstall(): Promise<UpdateStatus> {
    requireRestartable();
    if (downloading) await downloading;
    let staged = readStaged();
    if (!staged && latest) {
      await check({ wait: true });
      staged = readStaged();
    }
    if (!staged) throw new UpdateError(error ? `No update is ready: ${error}` : 'No update is ready to install.');
    writeJsonAtomic(paths.stagedInfo, { ...staged, appliesOnStart: true });
    return status();
  }

  function prepareRollback(): UpdateStatus {
    requireRestartable();
    const previous = readJson<{ version?: string }>(paths.previousInfo)?.version;
    if (!previous || !fs.existsSync(paths.previous))
      throw new UpdateError('There is no earlier version to go back to.');
    const rollbackRequest: LauncherRequest = { action: 'rollback' };
    writeJsonAtomic(paths.request, rollbackRequest);
    return status();
  }

  function setSettings(body: unknown): UpdateStatus {
    const autoInstallFixes = (body as any)?.autoInstallFixes;
    if (typeof autoInstallFixes !== 'boolean') throw new UpdateError('autoInstallFixes must be true or false.');
    if (!portable) throw new UpdateError('This copy runs from source and doesn’t update itself.');
    writeJsonAtomic(paths.settings, { autoInstallFixes });
    const staged = readStaged();
    if (staged?.kind === 'fix') writeJsonAtomic(paths.stagedInfo, { ...staged, appliesOnStart: autoInstallFixes });
    return status();
  }

  function acknowledge(): UpdateStatus {
    if (!portable) return status();
    const state = readState(paths);
    if (state.justUpdated || state.rolledBack) {
      delete state.justUpdated;
      delete state.rolledBack;
      writeState(paths, state);
    }
    return status();
  }

  function extensionVersion(): string | undefined {
    if (!portable) return undefined;
    const manifest = readJson<{ version?: unknown }>(path.join(root, 'extension', 'manifest.json'));
    return typeof manifest?.version === 'string' ? manifest.version : undefined;
  }

  function start(): void {
    if (!portable) return;
    // An update staged before this version was installed by hand is older than it: drop it.
    const staged = readJson<StagedInfo>(paths.stagedInfo);
    if (staged && !isNewerVersion(staged.version, current)) {
      fs.rmSync(paths.stagedInfo, { force: true });
      fs.rmSync(paths.staged, { recursive: true, force: true });
    }
    if (!checkEnabled) return;
    timers.push(setTimeout(() => void check(), options.firstCheckDelayMs ?? FIRST_CHECK_DELAY_MS));
    timers.push(setInterval(() => void check(), options.checkIntervalMs ?? CHECK_INTERVAL_MS));
    timers.forEach((timer) => timer.unref());
  }

  function stop(): void {
    timers.splice(0).forEach((timer) => clearTimeout(timer));
  }

  return {
    installKind: options.install.kind,
    canRestart: portable && Boolean(options.hasLauncher),
    status,
    check,
    prepareInstall,
    prepareRollback,
    setSettings,
    acknowledge,
    extensionVersion,
    start,
    stop,
  };
}
