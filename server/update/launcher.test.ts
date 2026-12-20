/**
 * T11 end to end: the real launcher and server bundles in a fake portable install, with releases served by a local
 * HTTP server. Installs a fix by restarting, keeps the student's .env and grades, then rolls back a release whose
 * server crashes at start.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { build, type Plugin } from 'esbuild';
import { readJson, updatePaths } from './layout';
import { makeRelease, readTree, tempDir, writeTree } from './testkit';

const repoRoot = path.resolve(import.meta.dirname, '..', '..');
const NODE = process.versions.node;
let serverJs = '';
let launcherJs = '';

const stubVite: Plugin = {
  name: 'stub-vite',
  setup(b) {
    b.onResolve({ filter: /^vite$/ }, () => ({ path: 'vite', namespace: 'stub-vite' }));
    b.onLoad({ filter: /.*/, namespace: 'stub-vite' }, () => ({
      contents: 'export function createServer() { throw new Error("no dev server"); }',
      loader: 'js',
    }));
  },
};

async function bundle(entry: string): Promise<string> {
  const result = await build({
    entryPoints: [path.join(repoRoot, entry)],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    plugins: [stubVite],
    write: false,
    logLevel: 'silent',
  });
  return result.outputFiles[0].text;
}

before(async () => {
  [serverJs, launcherJs] = await Promise.all([bundle('server/index.ts'), bundle('server/update/launcherMain.ts')]);
});

function filesOf(version: string, server = serverJs): Record<string, string> {
  return {
    'app/server.cjs': server,
    'app/launcher.cjs': launcherJs,
    'app/install.json': JSON.stringify({ kind: 'portable', version, repo: 'test/yo', node: NODE }),
    'app/.env.example': 'DEEPSEEK_API_KEY=""\n',
    'app/dist/index.html': `<html>${version}</html>`,
    'extension/manifest.json': JSON.stringify({ version }),
  };
}

const children: ChildProcess[] = [];
const servers: http.Server[] = [];
after(() => {
  children.forEach((child) => child.kill('SIGKILL'));
  servers.forEach((server) => server.close());
});

async function freePort(): Promise<number> {
  const probe = http.createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

test(
  'the launcher installs a fix by restarting and rolls back a release that crashes',
  { timeout: 90_000 },
  async () => {
    // A portable install of 0.9.0 with the student's own settings and grades.
    const root = tempDir('yo-grader-e2e-');
    writeTree(root, {
      ...filesOf('0.9.0'),
      'app/.env': 'UPDATE_CHECK=on\nSOMETHING_PRIVATE="keep me"\n',
      'app/data/revisions.json': '[]',
    });
    const studentEnv = readTree(root, 'app/.env');
    const studentGrades = readTree(root, 'app/data/revisions.json');

    // Releases, served like GitHub's /releases/latest/download/... and /releases/download/v<version>/...
    let release: ReturnType<typeof makeRelease> | undefined;
    const releases = http.createServer((req, res) => {
      const url = req.url ?? '';
      if (!release) return void res.writeHead(404).end();
      if (url === '/latest/download/latest.json') return void res.end(JSON.stringify(release.manifest));
      const version = release.manifest.version;
      if (url === `/download/v${version}/${release.manifest.update.file}`) return void res.end(release.updateZip);
      if (url === `/download/v${version}/${release.manifest.full.file}`) return void res.end(release.fullZip);
      res.writeHead(404).end();
    });
    servers.push(releases);
    await new Promise<void>((resolve) => releases.listen(0, '127.0.0.1', resolve));
    const releasesBase = `http://127.0.0.1:${(releases.address() as AddressInfo).port}`;

    const port = await freePort();
    let output = '';
    const launcher = spawn(process.execPath, [path.join(root, 'app', 'launcher.cjs')], {
      cwd: path.join(root, 'app'),
      env: {
        ...process.env,
        YO_GRADER_PORT: String(port),
        YO_UPDATE_TEST_RELEASES: releasesBase,
        NODE_ENV: 'production',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    children.push(launcher);
    launcher.stdout!.on('data', (chunk) => (output += chunk));
    launcher.stderr!.on('data', (chunk) => (output += chunk));
    const launcherExit = new Promise<number | null>((resolve) => launcher.on('exit', (code) => resolve(code)));

    const api = (method: string, urlPath: string) =>
      new Promise<any>((resolve, reject) => {
        const req = http.request(
          { host: '127.0.0.1', port, method, path: urlPath, headers: { host: `localhost:${port}` } },
          (res) => {
            let data = '';
            res.on('data', (chunk) => (data += chunk));
            res.on('end', () => {
              try {
                resolve(JSON.parse(data));
              } catch (error) {
                reject(error);
              }
            });
          }
        );
        req.on('error', reject);
        req.end();
      });
    const waitFor = async (what: string, condition: () => Promise<boolean>, ms = 20_000) => {
      const end = Date.now() + ms;
      for (;;) {
        if (await condition().catch(() => false)) return;
        if (Date.now() > end) assert.fail(`Timed out waiting for ${what}.\n--- launcher output ---\n${output}`);
        await new Promise((r) => setTimeout(r, 100));
      }
    };
    const runningVersion = (version: string) => async () => (await api('GET', '/api/health')).version === version;

    await waitFor('0.9.0 to start', runningVersion('0.9.0'));

    // 1. A fix: downloaded, staged, installed by a restart.
    release = makeRelease('0.9.1', { node: NODE, files: filesOf('0.9.1') });
    await api('POST', '/api/update/check');
    await waitFor('0.9.1 to be staged', async () => (await api('GET', '/api/update')).status.state === 'staged');
    const install = await api('POST', '/api/update/install');
    assert.equal(install.restarting, true, JSON.stringify(install));
    await waitFor('0.9.1 to start', runningVersion('0.9.1'));

    assert.equal(readTree(root, 'app/dist/index.html'), '<html>0.9.1</html>');
    assert.equal(readTree(root, 'app/.env'), studentEnv);
    assert.equal(readTree(root, 'app/data/revisions.json'), studentGrades);
    assert.equal((await api('GET', '/api/health')).extensionVersion, '0.9.1');
    const updated = (await api('GET', '/api/update')).status;
    assert.deepEqual(updated.justUpdated, { from: '0.9.0', to: '0.9.1' });
    assert.equal(updated.previous, '0.9.0');

    // 2. A release whose server crashes at start: the launcher goes back to 0.9.1 by itself.
    release = makeRelease('0.9.2', { node: NODE, files: filesOf('0.9.2', 'process.exit(3);') });
    await api('POST', '/api/update/check');
    await waitFor('0.9.2 to be staged', async () => (await api('GET', '/api/update')).status.state === 'staged');
    await api('POST', '/api/update/install');
    await waitFor('the rollback to 0.9.1', async () => {
      const status = (await api('GET', '/api/update')).status;
      return status.current === '0.9.1' && status.rolledBack?.from === '0.9.2';
    });
    assert.equal(readTree(root, 'app/dist/index.html'), '<html>0.9.1</html>');
    assert.equal(readTree(root, 'app/.env'), studentEnv);
    assert.deepEqual(readJson<any>(updatePaths(root).state)?.badVersions, ['0.9.2']);
    assert.match(output, /went back to 0\.9\.1/);

    // The broken version is not offered again.
    const after = await api('POST', '/api/update/check');
    assert.equal(after.status.latest, undefined);

    launcher.kill('SIGTERM');
    assert.equal(await launcherExit, 0, output);
    assert.equal(fs.existsSync(updatePaths(root).lock), false);
  }
);
