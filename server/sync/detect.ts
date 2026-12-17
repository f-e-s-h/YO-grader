import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SyncFolderCandidate } from '@contract/types';

/** What detection reads from the computer; tests pass fakes. */
export interface DetectEnv {
  platform: NodeJS.Platform;
  homedir: string;
  /** True when the path is an existing directory. */
  isDir(p: string): boolean;
  /** Entry names of a directory; [] when it can't be read. */
  list(p: string): string[];
}

export const realDetectEnv: DetectEnv = {
  platform: process.platform,
  homedir: os.homedir(),
  isDir(p) {
    try {
      return fs.statSync(p).isDirectory();
    } catch {
      return false;
    }
  },
  list(p) {
    try {
      return fs.readdirSync(p);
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
 */
export function detectSyncFolders(env: DetectEnv = realDetectEnv): SyncFolderCandidate[] {
  const found: string[] = [];
  const add = (p: string) => {
    if (env.isDir(p) && !found.includes(p)) found.push(p);
  };
  const p = env.platform === 'win32' ? path.win32 : path.posix;

  if (env.platform === 'win32') {
    // G: first (Drive's default letter), then the rest; A–C are never Drive's.
    const letters = ['G', ...'DEFHIJKLMNOPQRSTUVWXYZ'.split('')];
    for (const letter of letters) for (const name of MY_DRIVE_NAMES) add(`${letter}:\\${name}`);
  }
  if (env.platform === 'darwin') {
    const cloud = p.join(env.homedir, 'Library', 'CloudStorage');
    for (const entry of env
      .list(cloud)
      .filter((e) => e.startsWith('GoogleDrive'))
      .sort())
      for (const name of MY_DRIVE_NAMES) add(p.join(cloud, entry, name));
  }
  for (const name of MY_DRIVE_NAMES) add(p.join(env.homedir, name));

  return found.map((folder) => ({ label: 'Google Drive', path: folder }));
}
