#!/usr/bin/env node
/**
 * Builds the portable Windows version of YO Grader: one zip that runs without admin rights, git or npm.
 *
 *   node tools/build-portable.mjs [--node <version>] [--out <dir>] [--skip-build]
 *
 * The zip holds:
 *   Start YO Grader.bat   double-click to start (first start: asks for the API key in Notepad)
 *   LUE MINUT.txt         short instructions, Finnish and English
 *   runtime/node.exe      the official Windows Node.js, checked against nodejs.org's SHA-256 list
 *   app/                  the server bundled into one file, the built web app, the prompt texts, .env.example;
 *                         the app keeps its data (data/, .env) here, as in a normal checkout
 *   extension/            the built browser extension, for "Load unpacked"
 *
 * Builds on any OS (CI runs it on Linux): node.exe is downloaded, everything else is platform-independent.
 * Needs the `zip` and `unzip` commands.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const version = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version;

function arg(name) {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}
const outDir = path.resolve(root, arg('--out') || 'release');
const skipBuild = process.argv.includes('--skip-build');

function run(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: false, ...options });
  if (result.error || result.status !== 0) {
    throw new Error(
      `${cmd} ${args.join(' ')} failed${result.error ? `: ${result.error.message}` : ` (exit ${result.status})`}`
    );
  }
}

/** Windows batch files need CRLF line endings. */
const crlf = (text) => text.replace(/\r?\n/g, '\r\n');

/** The newest LTS release of Node.js 22 or newer, unless --node pins one (e.g. --node 22.12.0). */
async function nodeVersion() {
  const pinned = arg('--node');
  if (pinned) return pinned.replace(/^v/, '');
  const releases = await (await fetch('https://nodejs.org/dist/index.json')).json();
  const lts = releases.find(
    (r) => r.lts && Number(r.version.slice(1).split('.')[0]) >= 22 && r.files.includes('win-x64-zip')
  );
  if (!lts) throw new Error('No Node.js LTS release with a win-x64 zip found on nodejs.org.');
  return lts.version.slice(1);
}

/** Downloads node-v<version>-win-x64.zip (cached in release/.cache) and checks its SHA-256. */
async function nodeZip(nodeVer) {
  const name = `node-v${nodeVer}-win-x64.zip`;
  const cacheDir = path.join(outDir, '.cache');
  const file = path.join(cacheDir, name);
  const base = `https://nodejs.org/dist/v${nodeVer}`;

  const sums = await (await fetch(`${base}/SHASUMS256.txt`)).text();
  const expected = sums
    .split('\n')
    .find((line) => line.trim().endsWith(`  ${name}`))
    ?.split(/\s+/)[0];
  if (!expected) throw new Error(`${name} is not in ${base}/SHASUMS256.txt`);

  if (!existsSync(file)) {
    mkdirSync(cacheDir, { recursive: true });
    console.log(`Downloading ${base}/${name}`);
    const response = await fetch(`${base}/${name}`);
    if (!response.ok) throw new Error(`Downloading ${name} failed: HTTP ${response.status}`);
    writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  }
  const actual = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (actual !== expected) {
    rmSync(file);
    throw new Error(`${name}: SHA-256 mismatch (expected ${expected}, got ${actual}). Deleted it; run again.`);
  }
  return { file, folder: `node-v${nodeVer}-win-x64` };
}

/**
 * The server as one CommonJS file with every dependency inside, so the zip needs no node_modules. Vite is only
 * used by the dev server (NODE_ENV !== 'production'), so it is replaced by a stub instead of being bundled.
 */
async function bundleServer(outfile) {
  const stubVite = {
    name: 'stub-vite',
    setup(b) {
      b.onResolve({ filter: /^vite$/ }, () => ({ path: 'vite', namespace: 'stub-vite' }));
      b.onLoad({ filter: /.*/, namespace: 'stub-vite' }, () => ({
        contents:
          'export function createServer() { throw new Error("The portable YO Grader has no dev server: NODE_ENV must be production."); }',
        loader: 'js',
      }));
    },
  };
  await build({
    entryPoints: [path.join(root, 'server/index.ts')],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    plugins: [stubVite],
    logLevel: 'warning',
    legalComments: 'linked',
  });
}

const START_BAT = `@echo off
setlocal
title YO Grader
cd /d "%~dp0app"

if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo.
  echo  First start: Notepad opens your settings file.
  echo  Paste your DeepSeek or Gemini API key between the quotes, save, and close Notepad.
  echo.
  echo  Ensimmainen kaynnistys: Muistio avaa asetustiedoston.
  echo  Liita DeepSeek- tai Gemini-API-avaimesi lainausmerkkien valiin, tallenna ja sulje Muistio.
  echo.
  start /wait notepad ".env"
)

set NODE_ENV=production
echo  Starting YO Grader. Keep this window open while you practise; close it to stop YO Grader.
echo  YO Grader kaynnistyy. Pida tama ikkuna auki harjoitellessasi; sulje se, niin YO Grader pysahtyy.
echo.
start "" /b cmd /c "timeout /t 3 /nobreak >nul & start "" http://localhost:3000"
"%~dp0runtime\\node.exe" server.cjs

echo.
echo  YO Grader stopped. If it says "address already in use", YO Grader is already running in another window.
echo  YO Grader pysahtyi. Jos viesti on "address already in use", YO Grader on jo auki toisessa ikkunassa.
pause
`;

const README = (ver, nodeVer) => `YO Grader ${ver} for Windows (portable)
==========================================

SUOMEKSI

Ei vaadi järjestelmänvalvojan oikeuksia, gitiä eikä npm:ää. Kaikki on tässä kansiossa.

1. Pura zip kansioon, esimerkiksi Tiedostot\\YO Grader. Älä käynnistä sitä suoraan zipin esikatselusta.
2. Kaksoisnapsauta "Start YO Grader.bat".
   - Jos Windows sanoo "Windows suojasi tietokonettasi": Lisätietoja -> Suorita silti.
   - Ensimmäisellä kerralla Muistio aukeaa: liitä API-avaimesi lainausmerkkien väliin, tallenna ja sulje.
   - YO Grader aukeaa selaimeen osoitteessa http://localhost:3000. Pidä musta ikkuna auki.
3. Laajennus (kerran): avaa Chromessa chrome://extensions (Edgessä edge://extensions), laita
   Kehittäjätila päälle, valitse "Lataa pakkaamaton" ja valitse tästä kansiosta kansio "extension".
4. Avaa koe Valkolakissa, kirjoita vastaus, avaa hyvän vastauksen piirteet ja paina "Arvioi YO Graderilla".

Pikakuvake: napsauta "Start YO Grader.bat" hiiren oikealla painikkeella -> Luo pikakuvake, ja siirrä
pikakuvake työpöydälle.

Päivitys uuteen versioon: pura uusi zip uuteen kansioon ja kopioi vanhasta kansiosta tiedosto app\\.env
ja kansio app\\data samoihin paikkoihin uuteen kansioon. Lataa laajennus uudelleen: poista vanha
chrome://extensions-sivulla ja valitse "Lataa pakkaamaton" uudesta kansiosta.

Arvosanasi ovat tiedostossa app\\data\\revisions.json. Siirrä ne toiselle koneelle sovelluksen
Vie- ja Tuo-painikkeilla.

Koulun koneella kehittäjätila voi olla estetty ("organisaatiosi hallinnoima"). Silloin laajennusta ei voi
käyttää sillä koneella. Älä yritä kiertää koulun asetuksia.


IN ENGLISH

No admin rights, git or npm needed. Everything is in this folder.

1. Extract the zip, for example to Documents\\YO Grader (not just the zip preview in Downloads).
2. Double-click "Start YO Grader.bat".
   - If Windows says "Windows protected your PC": More info -> Run anyway.
   - The first time, Notepad opens: paste your API key between the quotes, save, close.
   - YO Grader opens in your browser at http://localhost:3000. Keep the black window open.
3. The extension (once): in Chrome open chrome://extensions (Edge: edge://extensions), turn on
   Developer mode, click "Load unpacked" and choose the "extension" folder in this folder.
4. Open an exam on Valkolakki, write your answer, open the HVP and click "Arvioi YO Graderilla".

Shortcut: right-click "Start YO Grader.bat" -> Create shortcut, and move it to your desktop.

Updating: extract the new zip to a new folder and copy app\\.env and the app\\data folder from the old
folder to the same places in the new one. Reload the extension (remove the old one in chrome://extensions,
then "Load unpacked" from the new folder).

Your grades are in app\\data\\revisions.json. To move them to another computer, use Vie (Export) and Tuo (Import)
in the app.

On a school computer, Developer mode may be blocked ("managed by your organization"). The extension then
can't be used on that computer. Don't try to get around the school's settings.


Includes Node.js ${nodeVer} (runtime\\node.exe, licence in runtime\\LICENSE) from https://nodejs.org.
`;

async function main() {
  const nodeVer = await nodeVersion();
  const zipName = `YO-Grader-${version}-windows-x64-portable.zip`;
  console.log(`Building ${zipName} with Node.js ${nodeVer}`);

  if (!skipBuild) {
    run(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'build']);
    run(process.execPath, [path.join(root, 'extension/build.mjs')]);
  }
  for (const needed of ['dist/index.html', 'extension/dist/manifest.json']) {
    if (!existsSync(path.join(root, needed))) throw new Error(`${needed} is missing: run without --skip-build.`);
  }

  const stage = path.join(outDir, 'YO Grader');
  rmSync(stage, { recursive: true, force: true });
  const appDir = path.join(stage, 'app');
  mkdirSync(path.join(stage, 'runtime'), { recursive: true });

  // app/: server bundle, web app, prompt texts (read at runtime from app/prompts), settings template.
  await bundleServer(path.join(appDir, 'server.cjs'));
  cpSync(path.join(root, 'dist'), path.join(appDir, 'dist'), {
    recursive: true,
    filter: (src) => !/\.(cjs|cjs\.map)$/.test(src), // dist/ may also hold `npm run build`'s own server bundle
  });
  cpSync(path.join(root, 'prompts'), path.join(appDir, 'prompts'), {
    recursive: true,
    filter: (src) => {
      const rel = path.relative(path.join(root, 'prompts'), src).split(path.sep);
      if (rel[0] === 'eval' || rel[0] === '__snapshots__') return false;
      const base = rel[rel.length - 1];
      return !/\.ts$/.test(base) && base !== 'CLAUDE.md' && base !== 'README.md';
    },
  });
  cpSync(path.join(root, '.env.example'), path.join(appDir, '.env.example'));
  mkdirSync(path.join(appDir, 'data'), { recursive: true });

  // extension/: the built extension, ready for "Load unpacked".
  cpSync(path.join(root, 'extension/dist'), path.join(stage, 'extension'), { recursive: true });

  // runtime/: node.exe and its licence, straight from the official zip.
  const { file, folder } = await nodeZip(nodeVer);
  run('unzip', ['-q', '-o', '-j', file, `${folder}/node.exe`, `${folder}/LICENSE`, '-d', path.join(stage, 'runtime')]);

  writeFileSync(path.join(stage, 'Start YO Grader.bat'), crlf(START_BAT));
  // UTF-8 with a BOM, so every Notepad version shows ä and ö correctly.
  writeFileSync(path.join(stage, 'LUE MINUT - README.txt'), '\uFEFF' + crlf(README(version, nodeVer)));

  const zipFile = path.join(outDir, zipName);
  rmSync(zipFile, { force: true });
  run('zip', ['-q', '-r', '-9', zipFile, 'YO Grader'], { cwd: outDir });
  console.log(`Done: ${path.relative(root, zipFile)}`);
}

main().catch((error) => {
  console.error(`\nPortable build failed: ${error.message}`);
  process.exit(1);
});
