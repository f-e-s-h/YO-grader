/**
 * T11: reads `latest.json` and downloads release files. Redirects are followed by hand, and every hop must stay on
 * GitHub over HTTPS (`github.com` redirects release downloads to a `*.githubusercontent.com` host). A download must
 * match the size and SHA-256 that `latest.json` lists, or it is deleted.
 */
import { createHash } from 'node:crypto';
import type { LatestReleaseManifest, ReleaseFile } from '@contract/types';
import { parseVersion } from '@domain/version';

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** Which URLs may be requested. The default allows only GitHub over HTTPS. */
export type UrlPolicy = (url: URL) => boolean;

export const githubOnly: UrlPolicy = (url) =>
  url.protocol === 'https:' && (url.hostname === 'github.com' || url.hostname.endsWith('.githubusercontent.com'));

export const MAX_MANIFEST_BYTES = 64 * 1024;
export const MAX_DOWNLOAD_BYTES = 150 * 1024 * 1024;
const MAX_REDIRECTS = 5;

export interface RequestOptions {
  fetch: FetchLike;
  allowUrl: UrlPolicy;
  timeoutMs: number;
}

/** GET with redirects followed by hand, each hop checked by `allowUrl`. */
export async function getFollowingRedirects(url: string, options: RequestOptions): Promise<Response> {
  let current = new URL(url);
  const signal = AbortSignal.timeout(options.timeoutMs);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!options.allowUrl(current)) throw new Error(`Refusing to download from ${current.host}.`);
    const response = await options.fetch(current.toString(), {
      redirect: 'manual',
      signal,
      headers: { 'User-Agent': 'yo-grader-updater', Accept: 'application/octet-stream, application/json' },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw new Error(`Redirect without a Location from ${current.host}.`);
      await response.body?.cancel().catch(() => {});
      current = new URL(location, current);
      continue;
    }
    return response;
  }
  throw new Error('Too many redirects.');
}

async function readLimited(response: Response, limit: number): Promise<Buffer> {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > limit) throw new Error('The file is larger than expected.');
  const reader = response.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Buffer[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => {});
      throw new Error('The file is larger than expected.');
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

const SHA256 = /^[0-9a-f]{64}$/;
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]*\.zip$/;

function validReleaseFile(value: any): value is ReleaseFile {
  return (
    value &&
    typeof value.file === 'string' &&
    FILE_NAME.test(value.file) &&
    Number.isInteger(value.size) &&
    value.size > 0 &&
    value.size <= MAX_DOWNLOAD_BYTES &&
    typeof value.sha256 === 'string' &&
    SHA256.test(value.sha256)
  );
}

/** Checks a parsed `latest.json`; throws with a plain message when something is missing or odd. */
export function parseManifest(value: any): LatestReleaseManifest {
  if (!value || value.format !== 1) throw new Error('latest.json has an unknown format.');
  if (!parseVersion(value.version)) throw new Error('latest.json has no readable version.');
  if (typeof value.node !== 'string' || !parseVersion(value.node))
    throw new Error('latest.json has no Node.js version.');
  if (!validReleaseFile(value.update) || !validReleaseFile(value.full)) {
    throw new Error('latest.json lists its files wrongly.');
  }
  return {
    format: 1,
    version: String(value.version).replace(/^v/, ''),
    publishedAt: typeof value.publishedAt === 'string' ? value.publishedAt : '',
    notes: typeof value.notes === 'string' ? value.notes.slice(0, 4000) : undefined,
    node: value.node,
    update: { file: value.update.file, size: value.update.size, sha256: value.update.sha256 },
    full: { file: value.full.file, size: value.full.size, sha256: value.full.sha256 },
  };
}

export async function fetchManifest(url: string, options: RequestOptions): Promise<LatestReleaseManifest> {
  const response = await getFollowingRedirects(url, options);
  if (response.status === 404) throw new Error('No release found on GitHub yet.');
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for latest.json.`);
  const body = await readLimited(response, MAX_MANIFEST_BYTES);
  let json: unknown;
  try {
    json = JSON.parse(body.toString('utf8'));
  } catch {
    throw new Error('latest.json is not valid JSON.');
  }
  return parseManifest(json);
}

/** Downloads `file` from `url` and checks its size and SHA-256. Kept in memory: it is unpacked right away. */
export async function downloadVerified(url: string, file: ReleaseFile, options: RequestOptions): Promise<Buffer> {
  const response = await getFollowingRedirects(url, options);
  if (!response.ok) throw new Error(`Downloading ${file.file} failed: HTTP ${response.status}.`);
  const data = await readLimited(response, Math.min(file.size, MAX_DOWNLOAD_BYTES));
  if (data.length !== file.size) {
    throw new Error(`${file.file} is ${data.length} bytes, expected ${file.size}. Try again later.`);
  }
  const sha256 = createHash('sha256').update(data).digest('hex');
  if (sha256 !== file.sha256) throw new Error(`${file.file} didn't pass the SHA-256 check, so it was thrown away.`);
  return data;
}
