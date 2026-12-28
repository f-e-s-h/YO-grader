#!/usr/bin/env node
/**
 * T11: the version the release job publishes after a merge to main.
 *
 *   node tools/next-version.mjs [--force]
 *
 * Prints the next version (e.g. `0.4.3`), or nothing when the newest release already contains this commit or no
 * shipped file changed since it (`--force` skips both checks). Never changes a file: the release job sets the version in
 * its own checkout only.
 *
 * - `package.json` holds `MAJOR.MINOR.0`. Infra bumps MINOR between rounds, when features land.
 * - If no `vMAJOR.MINOR.*` tag exists yet, that version is released as it is (`0.4.0`).
 * - Otherwise the next patch after the highest one (`0.4.2` → `0.4.3`): every merged fix is its own release.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const VERSION = /^v?(\d+)\.(\d+)\.(\d+)$/;

/** Paths whose changes reach the portable build. Docs and tests inside them don't count (see `shipsChanges`). */
export const SHIPPED_PATHS = [
  'app/',
  'server/',
  'prompts/',
  'shared/',
  'extension/',
  'tools/build-portable.mjs',
  '.env.example',
  'package.json',
  'package-lock.json',
];

const NOT_SHIPPED = [
  /(^|\/)(README|CLAUDE)\.md$/,
  /(^|\/)CHANGELOG\.md$/,
  /\.test\.ts$/,
  /(^|\/)(__snapshots__|__fixtures__)\//,
  /^extension\/test\//,
  /^prompts\/eval\//,
];

function parse(version) {
  const match = VERSION.exec(String(version).trim());
  return match ? match.slice(1, 4).map(Number) : null;
}

/** The next release version for `packageVersion` (`MAJOR.MINOR.PATCH`) given the repo's tags. */
export function nextVersion(packageVersion, tags) {
  const pkg = parse(packageVersion);
  if (!pkg) throw new Error(`package.json has no MAJOR.MINOR.PATCH version: ${packageVersion}`);
  const [major, minor, patch] = pkg;
  const patches = tags
    .map(parse)
    .filter((v) => v && v[0] === major && v[1] === minor)
    .map((v) => v[2]);
  if (patches.length === 0) return `${major}.${minor}.${patch}`;
  return `${major}.${minor}.${Math.max(patch, Math.max(...patches) + 1)}`;
}

const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** The highest release tag, e.g. `v0.4.2`, or undefined. */
export function latestTag(tags) {
  let best;
  let bestVersion;
  for (const tag of tags) {
    const v = tag.startsWith('v') && parse(tag);
    if (v && (!bestVersion || compare(v, bestVersion) > 0)) {
      best = tag;
      bestVersion = v;
    }
  }
  return best;
}

/** True when a changed file reaches the portable build (not a README, CLAUDE.md or test). */
export function shipsChanges(changedFiles) {
  return changedFiles.some(
    (file) =>
      SHIPPED_PATHS.some((p) => (p.endsWith('/') ? file.startsWith(p) : file === p)) &&
      !NOT_SHIPPED.some((re) => re.test(file))
  );
}

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

/** True when the checked-out commit is part of `tag`'s history: that release already has everything in it. */
function isInRelease(tag, root) {
  try {
    git(['merge-base', '--is-ancestor', 'HEAD', tag], root);
    return true;
  } catch (error) {
    if (error.status === 1) return false; // git's answer for "no"; anything else is a real failure
    throw error;
  }
}

/** What to release from the checkout at `root`: `{ version }`, or `{ skip }` with the reason not to. */
export function releaseFor(root, { force = false } = {}) {
  const { version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  const tags = git(['tag', '--list', 'v*'], root).split('\n').filter(Boolean);
  const latest = latestTag(tags);
  if (latest && !force) {
    // Two quick merges can reach the release job in the wrong order. The older one differs from the newer one's
    // release too, but releasing it would take the newer one's changes away again (0.5.2 did that to 0.5.1).
    if (isInRelease(latest, root)) return { skip: `This commit is already in ${latest}` };
    const changed = git(['diff', '--name-only', `${latest}..HEAD`], root)
      .split('\n')
      .filter(Boolean);
    if (!shipsChanges(changed)) return { skip: `Nothing that ships changed since ${latest}` };
  }
  return { version: nextVersion(version, tags) };
}

export function main(root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')) {
  const { version, skip } = releaseFor(root, { force: process.argv.includes('--force') });
  if (skip) console.error(`${skip}: no release.`);
  else console.log(version);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
