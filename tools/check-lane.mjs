#!/usr/bin/env node
/**
 * Fails if this branch changes any path outside the given lanes (see tools/lanes.json).
 *
 *   npm run lane:check -- <lane>[,<lane>] [--base <ref>]
 *
 * Changed paths are compared with the merge base of HEAD and <ref> (default origin/main) and include
 * committed, staged, unstaged and untracked (not ignored) files. A rename counts as a delete of the
 * old path plus an add of the new one, so both paths must be in a lane.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const lanesFile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'lanes.json');
const { lanes } = JSON.parse(readFileSync(lanesFile, 'utf8'));

function usage(message) {
  console.error(`lane:check: ${message}`);
  console.error('Usage: npm run lane:check -- <lane>[,<lane>] [--base <ref>]');
  console.error(`Lanes: ${Object.keys(lanes).join(', ')}`);
  process.exit(2);
}

let laneArg;
let baseRef = 'origin/main';
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--base') {
    baseRef = args[++i];
    if (!baseRef) usage('--base needs a ref, e.g. --base origin/main.');
  } else if (args[i].startsWith('--base=')) {
    baseRef = args[i].slice('--base='.length);
  } else if (laneArg === undefined) {
    laneArg = args[i];
  } else {
    usage(`unexpected argument "${args[i]}".`);
  }
}
if (!laneArg) usage('name the lane(s) to check against.');

const laneNames = laneArg
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
for (const name of laneNames) {
  if (!lanes[name]) usage(`unknown lane "${name}".`);
}

function git(...gitArgs) {
  return execFileSync('git', gitArgs, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

/** NUL-separated git output → list of paths. */
function paths(output) {
  return output.split('\0').filter(Boolean);
}

let mergeBase;
try {
  mergeBase = git('merge-base', 'HEAD', baseRef).trim();
} catch {
  console.error(`lane:check: can't find a merge base with "${baseRef}". Fetch it first, e.g. git fetch origin main.`);
  process.exit(2);
}

const changed = new Set([
  ...paths(git('diff', '--name-only', '--no-renames', '-z', mergeBase, 'HEAD')), // committed
  ...paths(git('diff', '--name-only', '--no-renames', '-z', '--cached', mergeBase)), // staged
  ...paths(git('diff', '--name-only', '--no-renames', '-z')), // unstaged
  ...paths(git('ls-files', '--others', '--exclude-standard', '-z')), // untracked
]);

function inLane(file, lane) {
  if (lane.rootFiles && !file.includes('/')) return true;
  return lane.paths.some((p) => p === '' || (p.endsWith('/') ? file.startsWith(p) : file === p));
}

const allowed = laneNames.map((name) => lanes[name]);
const sorted = [...changed].sort();
const outside = sorted.filter((file) => !allowed.some((lane) => inLane(file, lane)));

console.log(`Lane(s): ${laneNames.join(', ')}. Changes since ${mergeBase.slice(0, 7)} (merge base with ${baseRef}):`);
if (sorted.length === 0) console.log('  (none)');
for (const file of sorted) console.log(`  ${outside.includes(file) ? '✗' : '✓'} ${file}`);

if (outside.length > 0) {
  console.error(`\nlane:check failed: ${outside.length} path(s) outside lane(s) ${laneNames.join(', ')}:`);
  for (const file of outside) console.error(`  ${file}`);
  console.error('Move these changes to a branch of the right lane, or list what you need in your PR under "Needs:".');
  process.exit(1);
}
console.log(`\nlane:check passed: all ${sorted.length} changed path(s) are in lane(s) ${laneNames.join(', ')}.`);
