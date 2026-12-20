/**
 * T11: unpacks a downloaded, checked release zip into `update/staged/`. Only the paths `isAllowedTarget` allows are
 * written; an entry that tries to leave the folder (`..`, an absolute path, a drive letter) rejects the whole zip.
 * `staged.json` is written last, so the launcher never installs a half-unpacked update.
 */
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync } from 'fflate';
import type { UpdateKind } from '@contract/types';
import {
  isAllowedTarget,
  readJson,
  safeRelativePath,
  updatePaths,
  writeJsonAtomic,
  type InstallInfo,
  type StagedInfo,
} from './layout';

/** Unpacked size limit, against zip bombs. node.exe alone is about 80 MB. */
export const MAX_UNPACKED_BYTES = 400 * 1024 * 1024;

export class UnsafeZipError extends Error {}

export interface StageOptions {
  /** The install root (the "YO Grader" folder). */
  root: string;
  /** The version the zip must contain (checked against its `app/install.json`). */
  version: string;
  kind: UpdateKind;
  appliesOnStart: boolean;
  /** The running version. */
  from: string;
  /** Take `runtime/node.exe` too (only from the full zip, when the release has another Node.js). */
  includeRuntime: boolean;
  now?: () => Date;
}

/** Unpacks `zip` into `update/staged/` and writes `update/staged.json`. Throws, staging nothing, on a bad zip. */
export function stageZip(zip: Uint8Array, options: StageOptions): StagedInfo {
  const paths = updatePaths(options.root);
  fs.rmSync(paths.stagedInfo, { force: true });
  fs.rmSync(paths.staged, { recursive: true, force: true });

  let unpacked = 0;
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(zip, {
      filter(file) {
        if (file.name.endsWith('/')) return false;
        const rel = safeRelativePath(file.name);
        if (rel === null) throw new UnsafeZipError(`The update contains an unsafe path: ${file.name}`);
        if (!isAllowedTarget(rel, { includeRuntime: options.includeRuntime })) return false;
        unpacked += file.originalSize;
        if (unpacked > MAX_UNPACKED_BYTES) throw new UnsafeZipError('The update is too large to unpack.');
        return true;
      },
    });
  } catch (error: any) {
    if (error instanceof UnsafeZipError) throw error;
    throw new Error(`The update file couldn't be unpacked: ${error?.message || error}`);
  }

  try {
    for (const [name, data] of Object.entries(entries)) {
      const rel = safeRelativePath(name)!;
      const target = path.join(paths.staged, ...rel.split('/'));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, data);
    }

    for (const required of ['app/server.cjs', 'app/launcher.cjs', 'app/install.json', 'app/dist/index.html']) {
      if (!fs.existsSync(path.join(paths.staged, ...required.split('/')))) {
        throw new Error(`The update is missing ${required}.`);
      }
    }
    const info = readJson<Partial<InstallInfo>>(path.join(paths.staged, 'app', 'install.json'));
    if (info?.version !== options.version) {
      throw new Error(`The update says it is version ${info?.version ?? '?'}, not ${options.version}.`);
    }
  } catch (error) {
    fs.rmSync(paths.staged, { recursive: true, force: true });
    throw error;
  }

  const staged: StagedInfo = {
    version: options.version,
    kind: options.kind,
    appliesOnStart: options.appliesOnStart,
    from: options.from,
    stagedAt: (options.now?.() ?? new Date()).toISOString(),
  };
  writeJsonAtomic(paths.stagedInfo, staged);
  return staged;
}
