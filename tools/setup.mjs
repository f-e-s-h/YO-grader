#!/usr/bin/env node
/**
 * First-time setup (T10): `npm run setup`.
 *
 *   1. Checks that Node.js is version 20 or newer.
 *   2. Installs the dependencies if node_modules is missing.
 *   3. Copies .env.example to .env if there is no .env yet (an existing .env is never touched).
 *   4. Builds the browser extension into extension/dist.
 *   5. Prints the next steps.
 *
 * Plain Node.js with no dependencies and no shell commands, so it runs the same in Windows PowerShell, macOS and
 * Linux. Child processes are started with `process.execPath` (the running node), never through a shell.
 */
import { spawnSync } from 'node:child_process';
import { constants, copyFileSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const MIN_NODE_MAJOR = 20;
export const KEY_NAMES = ['DEEPSEEK_API_KEY', 'GEMINI_API_KEY'];

/** The major version of a Node.js version string such as "v22.3.0" (NaN if it can't be read). */
export function nodeMajor(version) {
  const match = /^v?(\d+)\./.exec(String(version));
  return match ? Number(match[1]) : NaN;
}

/** The names of the API keys that have a non-empty value in a .env file's text. Never returns the values. */
export function keysWithValues(envText) {
  const set = new Set();
  for (const line of String(envText).split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (!match || !KEY_NAMES.includes(match[1])) continue;
    let value = match[2].trim();
    const quote = value[0];
    if ((quote === '"' || quote === "'") && value.lastIndexOf(quote) > 0) {
      value = value.slice(1, value.lastIndexOf(quote));
    } else {
      value = value.replace(/(^|\s+)#.*$/, '');
    }
    if (value.trim()) set.add(match[1]);
  }
  return KEY_NAMES.filter((name) => set.has(name));
}

function step(text) {
  console.log(`\n> ${text}`);
}

function fail(text) {
  console.error(`\nSetup stopped: ${text}`);
  process.exit(1);
}

/** Runs a Node.js script or npm with the running node, in the repo root, and stops setup if it fails. */
function runNode(args, what, root) {
  const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' });
  if (result.error) fail(`${what} could not start: ${result.error.message}`);
  if (result.status !== 0) fail(`${what} failed (exit code ${result.status}). See the messages above.`);
}

/** The npm CLI script to run with node: the one running this script (npm run setup), else next to node. */
function npmCli() {
  const candidates = [
    process.env.npm_execpath,
    path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ];
  return candidates.find((file) => file && /npm-cli\.js$/.test(file) && existsSync(file));
}

export function main(root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')) {
  console.log('YO Grader setup');

  step('Checking Node.js');
  const major = nodeMajor(process.version);
  if (!(major >= MIN_NODE_MAJOR)) {
    fail(
      `YO Grader needs Node.js ${MIN_NODE_MAJOR} or newer, and this is ${process.version}. ` +
        'Install the LTS version from https://nodejs.org, open a new terminal, and run npm run setup again.'
    );
  }
  console.log(`  Node.js ${process.version}: OK`);

  step('Checking the dependencies');
  if (existsSync(path.join(root, 'node_modules', 'esbuild'))) {
    console.log('  Already installed.');
  } else {
    const cli = npmCli();
    if (!cli) fail('node_modules is missing and npm was not found. Run npm install, then npm run setup again.');
    console.log('  Installing (npm install), this takes a minute...');
    runNode([cli, 'install'], 'npm install', root);
  }

  step('Checking .env');
  const envFile = path.join(root, '.env');
  const exampleFile = path.join(root, '.env.example');
  let createdEnv = false;
  if (existsSync(envFile)) {
    console.log('  .env exists, left as it is.');
  } else {
    try {
      copyFileSync(exampleFile, envFile, constants.COPYFILE_EXCL);
      createdEnv = true;
      console.log('  Created .env from .env.example.');
    } catch (error) {
      fail(`could not create .env from .env.example: ${error.message}`);
    }
  }
  const keys = keysWithValues(readFileSync(envFile, 'utf8'));
  console.log(keys.length ? `  API key set: ${keys.join(', ')}` : '  No API key in .env yet.');

  step('Building the browser extension');
  runNode([path.join(root, 'extension', 'build.mjs')], 'The extension build', root);

  const extensionDist = path.join(root, 'extension', 'dist');
  const lines = ['', 'Setup is done. Next steps:', ''];
  let n = 1;
  if (!keys.length) {
    lines.push(
      `  ${n++}. Open ${createdEnv ? 'the new' : 'your'} .env file in a text editor and paste your DeepSeek or Gemini`,
      '     API key between the quotes, e.g. DEEPSEEK_API_KEY="sk-...". See "Add your AI API key" in README.md.',
      ''
    );
  }
  lines.push(
    `  ${n++}. Start the app, and keep that terminal open while you practise:`,
    '       npm run dev',
    '     Then open http://localhost:3000',
    '',
    `  ${n++}. In Chrome or Edge, open chrome://extensions, turn on Developer mode, click "Load unpacked"`,
    '     and choose this folder:',
    `       ${extensionDist}`,
    '     If the extension is already loaded, click its reload button instead.'
  );
  console.log(lines.join('\n'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
