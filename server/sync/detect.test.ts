import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectSyncFolders, type DetectEnv } from './detect';

function env(
  platform: NodeJS.Platform,
  dirs: string[],
  homedir: string,
  listing: Record<string, string[]> = {}
): DetectEnv {
  return { platform, homedir, isDir: (p) => dirs.includes(p), list: (p) => listing[p] ?? [] };
}

test('Windows streaming mode: G:\\Oma Drive (Finnish) and G:\\My Drive (English), G: first', () => {
  assert.deepEqual(detectSyncFolders(env('win32', ['G:\\Oma Drive'], 'C:\\Users\\opiskelija')), [
    { label: 'Google Drive', path: 'G:\\Oma Drive' },
  ]);
  assert.deepEqual(
    detectSyncFolders(env('win32', ['H:\\My Drive', 'G:\\My Drive'], 'C:\\Users\\a')).map((c) => c.path),
    ['G:\\My Drive', 'H:\\My Drive']
  );
});

test('Windows mirror mode: My Drive in the home folder', () => {
  assert.deepEqual(
    detectSyncFolders(env('win32', ['C:\\Users\\a\\My Drive'], 'C:\\Users\\a')).map((c) => c.path),
    ['C:\\Users\\a\\My Drive']
  );
});

test('macOS: ~/Library/CloudStorage/GoogleDrive-<account>/My Drive', () => {
  const cloud = '/Users/a/Library/CloudStorage';
  const found = detectSyncFolders(
    env('darwin', [`${cloud}/GoogleDrive-me@gmail.com/My Drive`], '/Users/a', {
      [cloud]: ['OneDrive-Personal', 'GoogleDrive-me@gmail.com'],
    })
  );
  assert.deepEqual(
    found.map((c) => c.path),
    [`${cloud}/GoogleDrive-me@gmail.com/My Drive`]
  );
});

test('nothing found: an empty list', () => {
  assert.deepEqual(detectSyncFolders(env('win32', ['C:\\Users\\a\\Documents'], 'C:\\Users\\a')), []);
  assert.deepEqual(detectSyncFolders(env('linux', [], '/home/a')), []);
});
