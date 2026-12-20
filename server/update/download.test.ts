/** T11: latest.json and downloads stay on GitHub over HTTPS and must match the listed size and SHA-256. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { downloadVerified, fetchManifest, getFollowingRedirects, githubOnly, parseManifest } from './download';
import { makeRelease, releaseFetch } from './testkit';

const LATEST = 'https://github.com/test/yo/releases/latest/download/latest.json';

test('reads latest.json through the GitHub redirect', async () => {
  const release = makeRelease('0.4.2');
  const { fetch, requested } = releaseFetch(() => release);
  const manifest = await fetchManifest(LATEST, { fetch, allowUrl: githubOnly, timeoutMs: 5000 });
  assert.deepEqual(manifest, release.manifest);
  assert.deepEqual(requested, [LATEST, 'https://release-assets.githubusercontent.com/test/latest.json']);
});

test('no release yet is a plain message', async () => {
  const { fetch } = releaseFetch(() => undefined);
  await assert.rejects(fetchManifest(LATEST, { fetch, allowUrl: githubOnly, timeoutMs: 5000 }), /No release found/);
});

test('refuses redirects off GitHub and plain http, before requesting them', async () => {
  const requested: string[] = [];
  const fetch = async (url: string) => {
    requested.push(url);
    return new Response(null, { status: 302, headers: { location: 'https://evil.example.com/latest.json' } });
  };
  await assert.rejects(
    getFollowingRedirects(LATEST, { fetch, allowUrl: githubOnly, timeoutMs: 5000 }),
    /Refusing to download from evil\.example\.com/
  );
  assert.deepEqual(requested, [LATEST]);
  await assert.rejects(
    getFollowingRedirects('http://github.com/x', { fetch, allowUrl: githubOnly, timeoutMs: 5000 }),
    /Refusing/
  );
  assert.equal(githubOnly(new URL('https://github.com.evil.com/x')), false);
  assert.equal(githubOnly(new URL('https://objects.githubusercontent.com/x')), true);
});

test('a download must match the listed size and SHA-256', async () => {
  const release = makeRelease('0.4.2');
  const { fetch } = releaseFetch(() => release);
  const url = `https://github.com/test/yo/releases/download/v0.4.2/${release.manifest.update.file}`;
  const options = { fetch, allowUrl: githubOnly, timeoutMs: 5000 };
  const data = await downloadVerified(url, release.manifest.update, options);
  assert.deepEqual(new Uint8Array(data), release.updateZip);

  await assert.rejects(
    downloadVerified(url, { ...release.manifest.update, sha256: 'a'.repeat(64) }, options),
    /SHA-256 check/
  );
  await assert.rejects(
    downloadVerified(url, { ...release.manifest.update, size: release.manifest.update.size + 1 }, options),
    /expected/
  );
  await assert.rejects(
    downloadVerified(url, { ...release.manifest.update, size: release.manifest.update.size - 1 }, options),
    /larger than expected/
  );
});

test('parseManifest rejects odd latest.json files', () => {
  const good = makeRelease('0.4.2').manifest;
  assert.equal(parseManifest(good).version, '0.4.2');
  assert.equal(parseManifest({ ...good, version: 'v0.4.2' }).version, '0.4.2');
  const bad: [string, unknown][] = [
    ['format', { ...good, format: 2 }],
    ['version', { ...good, version: 'latest' }],
    ['node', { ...good, node: undefined }],
    ['traversal', { ...good, update: { ...good.update, file: '../x.zip' } }],
    ['not a zip', { ...good, update: { ...good.update, file: 'x.exe' } }],
    ['sha', { ...good, full: { ...good.full, sha256: 'xyz' } }],
    ['size', { ...good, full: { ...good.full, size: -1 } }],
    ['null', null],
  ];
  for (const [what, value] of bad) assert.throws(() => parseManifest(value), Error, what);
});
