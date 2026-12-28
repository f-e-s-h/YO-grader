import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cachedDetection, detectSyncFolders, type DetectEnv } from './detect';

function env(
  platform: NodeJS.Platform,
  dirs: string[],
  homedir: string,
  listing: Record<string, string[]> = {}
): DetectEnv {
  return { platform, homedir, isDir: async (p) => dirs.includes(p), list: async (p) => listing[p] ?? [] };
}

test('Windows streaming mode: G:\\Oma Drive (Finnish) and G:\\My Drive (English), G: first', async () => {
  assert.deepEqual(await detectSyncFolders(env('win32', ['G:\\Oma Drive'], 'C:\\Users\\opiskelija')), [
    { label: 'Google Drive', path: 'G:\\Oma Drive' },
  ]);
  assert.deepEqual(
    (await detectSyncFolders(env('win32', ['H:\\My Drive', 'G:\\My Drive'], 'C:\\Users\\a'))).map((c) => c.path),
    ['G:\\My Drive', 'H:\\My Drive']
  );
});

test('Windows mirror mode: My Drive in the home folder', async () => {
  assert.deepEqual(
    (await detectSyncFolders(env('win32', ['C:\\Users\\a\\My Drive'], 'C:\\Users\\a'))).map((c) => c.path),
    ['C:\\Users\\a\\My Drive']
  );
});

test('macOS: ~/Library/CloudStorage/GoogleDrive-<account>/My Drive', async () => {
  const cloud = '/Users/a/Library/CloudStorage';
  const found = await detectSyncFolders(
    env('darwin', [`${cloud}/GoogleDrive-me@gmail.com/My Drive`], '/Users/a', {
      [cloud]: ['OneDrive-Personal', 'GoogleDrive-me@gmail.com'],
    })
  );
  assert.deepEqual(
    found.map((c) => c.path),
    [`${cloud}/GoogleDrive-me@gmail.com/My Drive`]
  );
});

test('nothing found: an empty list', async () => {
  assert.deepEqual(await detectSyncFolders(env('win32', ['C:\\Users\\a\\Documents'], 'C:\\Users\\a')), []);
  assert.deepEqual(await detectSyncFolders(env('linux', [], '/home/a')), []);
});

test('L17: a found list is used again for a minute; a slow check answers with the last known list', async () => {
  let time = 0;
  let checks = 0;
  let answer: (found: { label: string; path: string }[]) => void = () => {};
  const detect = cachedDetection(
    () => {
      checks++;
      return new Promise((resolve) => (answer = resolve));
    },
    { cacheMs: 60_000, waitMs: 20, now: () => time }
  );
  const drive = [{ label: 'Google Drive', path: 'G:\\Oma Drive' }];
  assert.deepEqual(await detect(), [], 'an offline drive: no answer yet');
  assert.deepEqual(await detect(), []);
  assert.equal(checks, 1, 'the slow check is not started twice');
  answer(drive);
  await new Promise((resolve) => setTimeout(resolve));
  assert.deepEqual(await detect(), drive);
  time = 59_999;
  await detect();
  assert.equal(checks, 1);
  time = 60_000;
  assert.deepEqual(await detect(), drive, 'the last list while a new check runs');
  assert.equal(checks, 2);
});
