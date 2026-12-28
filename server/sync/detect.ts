import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SyncFolderCandidate } from '@contract/types';

/** What detection reads from the computer; tests pass fakes. */
export interface DetectEnv {
  platform: NodeJS.Platform;
  homedir: string;
  /** True when the path is an existing directory. */
  isDir(p: string): Promise<boolean>;
  /** Entry names of a directory; [] when it can't be read. */
  list(p: string): Promise<string[]>;
}

export const realDetectEnv: DetectEnv = {
  platform: process.platform,
  homedir: os.homedir(),
  async isDir(p) {
    try {
      return (await fs.promises.stat(p)).isDirectory();
    } catch {
      return false;
    }
  },
  async list(p) {
    try {
      return await fs.promises.readdir(p);
    } catch {
      return [];
    }
  },
};

/** "My Drive" in English, "Oma Drive" in Finnish: the folder Google Drive for desktop shows your files in. */
const MY_DRIVE_NAMES = ['My Drive', 'Oma Drive'];

/**
 * Google Drive folders on this computer that sync can use, in the order to suggest them:
 * - Windows, streaming mode (the default): a virtual drive, usually G:, holding "My Drive" / "Oma Drive";
 * - Windows and macOS, mirror mode: "My Drive" / "Oma Drive" in the home folder;
 * - macOS, streaming mode: ~/Library/CloudStorage/GoogleDrive-<account>/My Drive.
 *
 * One path at a time, on purpose (L17): an offline network drive can hold a check for many seconds, and several at once
 * would use up the threads that also read the grades.
 */
export async function detectSyncFolders(env: DetectEnv = realDetectEnv): Promise<SyncFolderCandidate[]> {
  const found: string[] = [];
  const add = async (p: string) => {
    if (!found.includes(p) && (await env.isDir(p))) found.push(p);
  };
  const p = env.platform === 'win32' ? path.win32 : path.posix;

  if (env.platform === 'win32') {
    // G: first (Drive's default letter), then the rest; A–C are never Drive's.
    const letters = ['G', ...'DEFHIJKLMNOPQRSTUVWXYZ'.split('')];
    for (const letter of letters) for (const name of MY_DRIVE_NAMES) await add(`${letter}:\\${name}`);
  }
  if (env.platform === 'darwin') {
    const cloud = p.join(env.homedir, 'Library', 'CloudStorage');
    for (const entry of (await env.list(cloud)).filter((e) => e.startsWith('GoogleDrive')).sort())
      for (const name of MY_DRIVE_NAMES) await add(p.join(cloud, entry, name));
  }
  for (const name of MY_DRIVE_NAMES) await add(p.join(env.homedir, name));

  return found.map((folder) => ({ label: 'Google Drive', path: folder }));
}

/** How long a found list is used again, and how long an answer waits for a new one. */
const CACHE_MS = 60_000;
const WAIT_MS = 2000;

/**
 * L17: `detect` with its result kept for a minute, since the Setup page asks on every load. When the check takes longer
 * than `waitMs` (an offline network drive), the last known list is returned and the check goes on in the background.
 */
export function cachedDetection(
  detect: () => SyncFolderCandidate[] | Promise<SyncFolderCandidate[]>,
  { cacheMs = CACHE_MS, waitMs = WAIT_MS, now = Date.now } = {}
): () => Promise<SyncFolderCandidate[]> {
  let known: SyncFolderCandidate[] = [];
  let checkedAt = -Infinity;
  let checking: Promise<void> | undefined;
  return async () => {
    if (now() - checkedAt < cacheMs) return known;
    checking ??= (async () => {
      try {
        known = await detect();
        checkedAt = now();
      } catch {
        // Keep the last list; the next call checks again.
      } finally {
        checking = undefined;
      }
    })();
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([checking, new Promise<void>((resolve) => (timer = setTimeout(resolve, waitMs)))]);
    clearTimeout(timer);
    return known;
  };
}
