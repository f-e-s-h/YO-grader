/** Test helpers for the self-update (T11): fake installs and release zips. Not a test file itself. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { zipSync } from 'fflate';
import type { LatestReleaseManifest, ReleaseFile } from '@contract/types';

export function tempDir(prefix = 'yo-grader-update-'): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function writeTree(root: string, files: Record<string, string>): void {
  for (const [rel, content] of Object.entries(files)) {
    const file = path.join(root, ...rel.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
}

export function readTree(root: string, rel: string): string {
  return fs.readFileSync(path.join(root, ...rel.split('/')), 'utf8');
}

export const exists = (root: string, rel: string) => fs.existsSync(path.join(root, ...rel.split('/')));

export function installJson(version: string, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ kind: 'portable', version, repo: 'test/yo', node: '22.12.0', ...extra });
}

/** The files of a fake version `version`: what an update zip holds, keyed by path under `YO Grader/`. */
export function releaseFiles(version: string, extra: Record<string, string> = {}): Record<string, string> {
  return {
    'app/server.cjs': `// server ${version}`,
    'app/launcher.cjs': `// launcher ${version}`,
    'app/install.json': installJson(version),
    'app/.env.example': 'DEEPSEEK_API_KEY=""\n',
    'app/dist/index.html': `<html>${version}</html>`,
    'app/prompts/common.md': `prompt ${version}`,
    'extension/manifest.json': JSON.stringify({ version }),
    'extension/content.js': `// content ${version}`,
    ...extra,
  };
}

/** A fake portable install of `version`, with the student's own `.env` and grades. */
export function makeInstall(version: string, extra: Record<string, string> = {}): string {
  const root = tempDir('yo-grader-install-');
  writeTree(root, {
    ...releaseFiles(version),
    'app/.env': 'DEEPSEEK_API_KEY="sk-student-secret"\n',
    'app/data/revisions.json': '[{"id":"keep-me"}]',
    'runtime/node.exe': 'node 22.12.0',
    'Start YO Grader.bat': '@echo off',
    ...extra,
  });
  return root;
}

/** A zip with every path under `YO Grader/` (or as given, when `raw`). */
export function zip(files: Record<string, string>, { raw = false } = {}): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const [name, content] of Object.entries(files)) {
    entries[raw ? name : `YO Grader/${name}`] = new TextEncoder().encode(content);
  }
  return zipSync(entries);
}

export function releaseFile(name: string, data: Uint8Array): ReleaseFile {
  return { file: name, size: data.byteLength, sha256: createHash('sha256').update(data).digest('hex') };
}

/** A release: its update zip, full zip and `latest.json`. */
export function makeRelease(version: string, options: { node?: string; files?: Record<string, string> } = {}) {
  const files = options.files ?? releaseFiles(version);
  const updateZip = zip(files);
  const fullZip = zip({ ...files, 'runtime/node.exe': `node ${options.node ?? '22.12.0'}`, 'runtime/LICENSE': 'MIT' });
  const manifest: LatestReleaseManifest = {
    format: 1,
    version,
    publishedAt: '2026-12-20T10:00:00.000Z',
    notes: `Notes for ${version}`,
    node: options.node ?? '22.12.0',
    update: releaseFile(`YO-Grader-${version}-update.zip`, updateZip),
    full: releaseFile(`YO-Grader-${version}-windows-x64-portable.zip`, fullZip),
  };
  return { manifest, updateZip, fullZip };
}

type Release = ReturnType<typeof makeRelease>;

/**
 * A stub `fetch` for `https://github.com/test/yo/releases`: `latest.json` redirects to a githubusercontent host, as
 * GitHub does. Records every URL requested.
 */
export function releaseFetch(getRelease: () => Release | undefined) {
  const requested: string[] = [];
  const base = 'https://github.com/test/yo/releases';
  const cdn = 'https://release-assets.githubusercontent.com/test';
  const fetchStub = async (url: string): Promise<Response> => {
    requested.push(url);
    const release = getRelease();
    if (url === `${base}/latest/download/latest.json`) {
      if (!release) return new Response('Not Found', { status: 404 });
      return new Response(null, { status: 302, headers: { location: `${cdn}/latest.json` } });
    }
    if (release && url === `${cdn}/latest.json`) return new Response(JSON.stringify(release.manifest));
    if (release && url === `${base}/download/v${release.manifest.version}/${release.manifest.update.file}`) {
      return new Response(null, { status: 302, headers: { location: `${cdn}/update.zip` } });
    }
    if (release && url === `${base}/download/v${release.manifest.version}/${release.manifest.full.file}`) {
      return new Response(null, { status: 302, headers: { location: `${cdn}/full.zip` } });
    }
    if (release && url === `${cdn}/update.zip`) return new Response(release.updateZip);
    if (release && url === `${cdn}/full.zip`) return new Response(release.fullZip);
    return new Response('Not Found', { status: 404 });
  };
  return { fetch: fetchStub, requested };
}
