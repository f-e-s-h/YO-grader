/**
 * T11: the portable build's launcher (`app/launcher.cjs`, started by `Start YO Grader.bat`). It installs a staged
 * update, starts the server as a child process and waits:
 *
 * - exit code 75 (`RESTART_EXIT_CODE`): the server asked for a restart (Update now, Restart now, Go back), so the
 *   launcher installs or rolls back and starts it again;
 * - any other failure right after an update (before the server says `ready`, or within `firstBootGraceMs` after):
 *   the new version is broken, so the launcher puts the previous one back and starts that;
 * - anything else ends the launcher with the server's exit code.
 *
 * It imports nothing but `layout.ts` and `apply.ts`, so it stays small, and it never changes itself while running.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { applyStaged, emptyTrash, rollback } from './apply';
import {
  ADDRESS_IN_USE_EXIT_CODE,
  readJson,
  readState,
  RESTART_EXIT_CODE,
  updatePaths,
  writeState,
  type LauncherRequest,
  type StagedInfo,
  type UpdatePaths,
} from './layout';

export interface LauncherOptions {
  /** The install root (the "YO Grader" folder). */
  root: string;
  /** Node.js for the server: `runtime/node.exe` when it exists, else the launcher's own. */
  nodePath?: string;
  /** How long the new version must keep running after `ready` before it counts as good. */
  firstBootGraceMs?: number;
  env?: NodeJS.ProcessEnv;
  log?: (line: string) => void;
}

interface ServerRun {
  code: number | null;
  ready: boolean;
}

const say = (log: (line: string) => void, en: string, fi: string) => {
  log(`[YO Grader] ${en}`);
  log(`[YO Grader] ${fi}`);
};

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error: any) {
    return error?.code === 'EPERM';
  }
}

/** Takes `update/launcher.lock`; false when another launcher that is still running holds it. */
export function takeLock(paths: UpdatePaths): boolean {
  fs.mkdirSync(paths.update, { recursive: true });
  try {
    fs.writeFileSync(paths.lock, String(process.pid), { flag: 'wx' });
    return true;
  } catch (error: any) {
    if (error?.code !== 'EEXIST') throw error;
    const holder = Number(fs.readFileSync(paths.lock, 'utf8').trim());
    if (Number.isInteger(holder) && holder > 0 && holder !== process.pid && isAlive(holder)) return false;
    fs.writeFileSync(paths.lock, String(process.pid));
    return true;
  }
}

function releaseLock(paths: UpdatePaths): void {
  try {
    if (fs.readFileSync(paths.lock, 'utf8').trim() === String(process.pid)) fs.rmSync(paths.lock, { force: true });
  } catch {
    // Already gone.
  }
}

/** What to do before (re)starting the server: a rollback the server asked for, or install a staged update. */
async function prepare(paths: UpdatePaths, log: (line: string) => void): Promise<void> {
  const request = readJson<LauncherRequest>(paths.request);
  fs.rmSync(paths.request, { force: true });
  if (request?.action === 'rollback') {
    const result = await rollback(paths.root);
    if (result.ok) say(log, `Went back to ${result.to}.`, `Palattiin versioon ${result.to}.`);
    else say(log, `Couldn't go back: ${result.error}`, `Paluu edelliseen versioon epäonnistui: ${result.error}`);
    return;
  }
  const staged = readJson<StagedInfo>(paths.stagedInfo);
  if (!staged?.appliesOnStart) return;
  say(log, `Installing update ${staged.version}…`, `Asennetaan päivitystä ${staged.version}…`);
  const result = await applyStaged(paths.root);
  if (result.ok) {
    say(log, `Updated ${result.from} → ${result.to}.`, `Päivitetty: ${result.from} → ${result.to}.`);
  } else {
    say(
      log,
      `The update to ${result.to} couldn't be installed (${result.error}). Starting ${result.from} instead.`,
      `Päivitystä ${result.to} ei voitu asentaa (${result.error}). Käynnistetään ${result.from}.`
    );
  }
}

function runServer(paths: UpdatePaths, options: LauncherOptions): Promise<ServerRun> {
  const runtimeNode = path.join(paths.root, 'runtime', 'node.exe');
  const nodePath = options.nodePath ?? (fs.existsSync(runtimeNode) ? runtimeNode : process.execPath);
  const grace = options.firstBootGraceMs ?? 20_000;

  return new Promise((resolve) => {
    let ready = false;
    let graceTimer: NodeJS.Timeout | undefined;
    const child = spawn(nodePath, ['server.cjs'], {
      cwd: paths.app,
      stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
      env: { ...(options.env ?? process.env), YO_LAUNCHER: '1' },
      windowsHide: false,
    });
    const forwardTerm = () => child.kill('SIGTERM');
    process.on('SIGTERM', forwardTerm);

    child.on('message', (message: any) => {
      if (message?.type !== 'ready' || ready) return;
      ready = true;
      if (!readState(paths).firstBoot) return;
      graceTimer = setTimeout(() => {
        const state = readState(paths);
        delete state.firstBoot;
        writeState(paths, state);
      }, grace);
    });
    const finish = (run: ServerRun) => {
      if (graceTimer) clearTimeout(graceTimer);
      process.off('SIGTERM', forwardTerm);
      resolve(run);
    };
    child.on('error', (error) => {
      options.log?.(`[YO Grader] Couldn't start the server: ${error.message}`);
      finish({ code: 1, ready });
    });
    child.on('exit', (code) => finish({ code, ready }));
  });
}

/** Runs until the server stops for good; returns the exit code for the launcher. */
export async function runLauncher(options: LauncherOptions): Promise<number> {
  const log = options.log ?? ((line: string) => console.log(line));
  const paths = updatePaths(options.root);
  if (!takeLock(paths)) {
    say(
      log,
      'YO Grader is already running in another window. Use that one, or close it first.',
      'YO Grader on jo käynnissä toisessa ikkunassa. Käytä sitä tai sulje se ensin.'
    );
    return 1;
  }
  // Ctrl+C reaches the server too; the launcher waits for it to save and stop.
  const ignoreInterrupt = () => {};
  process.on('SIGINT', ignoreInterrupt);
  try {
    emptyTrash(paths);
    for (;;) {
      await prepare(paths, log);
      const run = await runServer(paths, { ...options, log });
      if (run.code === RESTART_EXIT_CODE) continue;
      const firstBoot = readState(paths).firstBoot;
      if (firstBoot && run.code !== 0 && run.code !== null && run.code !== ADDRESS_IN_USE_EXIT_CODE) {
        const result = await rollback(paths.root);
        if (result.ok) {
          say(
            log,
            `Version ${result.from} stopped right after the update, so YO Grader went back to ${result.to}.`,
            `Versio ${result.from} pysähtyi heti päivityksen jälkeen, joten YO Grader palasi versioon ${result.to}.`
          );
          continue;
        }
        say(log, `Going back failed: ${result.error}`, `Paluu edelliseen versioon epäonnistui: ${result.error}`);
      }
      return run.code ?? 0;
    }
  } finally {
    process.off('SIGINT', ignoreInterrupt);
    releaseLock(paths);
  }
}
