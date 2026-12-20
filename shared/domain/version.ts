/**
 * T11: version numbers for the self-update. `MAJOR.MINOR.PATCH`, optionally with a leading `v`. A higher patch is a
 * fix (installed by itself); a higher minor or major is a feature update (waits for the Update button).
 */
import type { UpdateKind } from '@contract/types';

export interface ParsedVersion {
  major: number;
  minor: number;
  patch: number;
}

/** `'v0.4.2'` or `'0.4.2'` → `{ major: 0, minor: 4, patch: 2 }`; null for anything else (pre-release tags included). */
export function parseVersion(text: unknown): ParsedVersion | null {
  if (typeof text !== 'string') return null;
  const match = /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(text.trim());
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

/** Negative when a < b, 0 when equal, positive when a > b. An unreadable version sorts below every readable one. */
export function compareVersions(a: unknown, b: unknown): number {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return (pa ? 1 : 0) - (pb ? 1 : 0);
  return pa.major - pb.major || pa.minor - pb.minor || pa.patch - pb.patch;
}

/** True when `candidate` is a readable version newer than `current`. */
export function isNewerVersion(candidate: unknown, current: unknown): boolean {
  return parseVersion(candidate) !== null && compareVersions(candidate, current) > 0;
}

/**
 * What moving from `current` to `latest` is: `'none'` (not newer, or unreadable), `'fix'` (same major and minor) or
 * `'feature'`. An unreadable `current` (e.g. a dev build) with a readable `latest` counts as a feature update, so
 * nothing installs without a click.
 */
export function updateKind(current: unknown, latest: unknown): UpdateKind | 'none' {
  const pl = parseVersion(latest);
  if (!pl) return 'none';
  const pc = parseVersion(current);
  if (!pc) return 'feature';
  if (compareVersions(latest, current) <= 0) return 'none';
  return pc.major === pl.major && pc.minor === pl.minor ? 'fix' : 'feature';
}
