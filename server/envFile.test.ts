import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import dotenv from 'dotenv';
import { isApiKeyText, setEnvValue, writeEnvValue } from './envFile';

const NAME = 'DEEPSEEK_API_KEY';
const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'yo-grader-env-'));

test('T12: only the key changes; other lines, comments and line endings stay', () => {
  const text = `# my notes = keep\r\nEXTENSION_ID=""\r\n${NAME}="old"\r\n\r\nUPDATE_CHECK="off" # why\r\n`;
  assert.equal(setEnvValue(text, NAME, 'sk-new'), text.replace('"old"', '"sk-new"'));
  assert.equal(setEnvValue(text, NAME, ''), text.replace('"old"', '""'));
});

test('T12: every way the line may have been written by hand', () => {
  const cases: [string, string][] = [
    [`${NAME}=old`, `${NAME}="new"`],
    [`${NAME}=`, `${NAME}="new"`],
    [`${NAME}='old' # mine`, `${NAME}="new" # mine`],
    [`${NAME}=old # mine`, `${NAME}="new" # mine`],
    [`  export ${NAME} = "old"`, `  export ${NAME} = "new"`],
    [`${NAME}="" sk-after-the-quotes`, `${NAME}="new"`],
    [`${NAME}="\nsk-old\n"\nA=1`, `${NAME}="new"\nA=1`],
    [`${NAME}="no end quote\nA="1"`, `${NAME}="new"\nA="1"`],
    [`${NAME}=a\nA=1\n${NAME}=b`, `${NAME}="new"\nA=1\n${NAME}="new"`],
    [`#${NAME}=old\nA=1`, `#${NAME}=old\nA=1\n${NAME}="new"\n`],
    [`MY_${NAME}=x\n`, `MY_${NAME}=x\n${NAME}="new"\n`],
    [`A=1\r\n`, `A=1\r\n${NAME}="new"\r\n`],
    ['', `${NAME}="new"\n`],
  ];
  for (const [before, after] of cases) {
    const next = setEnvValue(before, NAME, 'new');
    assert.equal(next, after, JSON.stringify(before));
    assert.equal(dotenv.parse(next)[NAME], 'new', JSON.stringify(before));
  }
});

test('T12: a key with "$" is written as it is', () => {
  assert.equal(setEnvValue(`${NAME}="old"`, NAME, "a$&b$1$'"), `${NAME}="a$&b$1$'"`);
});

test('T12: text that could add a line or a setting is not a key', () => {
  for (const good of ['sk-0123456789abcdef', 'a.b_c-d']) assert.ok(isApiKeyText(good), good);
  for (const bad of ['', 'a b', 'a\nEXTENSION_ID=*', 'a\r', 'a"b', "a'b", 'a`b', 'a#b', 'a\\n', 'ä', 'x'.repeat(513)]) {
    assert.ok(!isApiKeyText(bad), JSON.stringify(bad));
  }
});

test('T12: writes the file whole, keeps bytes that are not UTF-8 and a BOM, and leaves no temporary file', () => {
  const dir = tempDir();
  const file = path.join(dir, '.env');
  const ansi = Buffer.concat([Buffer.from([0x23, 0x20, 0xe4, 0xf6, 0x0a]), Buffer.from(`${NAME}="old"\n`)]);
  fs.writeFileSync(file, ansi);
  writeEnvValue(file, NAME, 'new');
  assert.deepEqual([...fs.readFileSync(file).subarray(0, 5)], [...ansi.subarray(0, 5)]);
  assert.equal(dotenv.parse(fs.readFileSync(file))[NAME], 'new');

  fs.writeFileSync(file, `\uFEFF${NAME}="old"\n`);
  writeEnvValue(file, NAME, 'new');
  assert.equal(fs.readFileSync(file, 'utf8'), `\uFEFF${NAME}="new"\n`);
  assert.deepEqual(fs.readdirSync(dir), ['.env']);
});

test('T12: without a .env it starts from .env.example', () => {
  const dir = tempDir();
  fs.writeFileSync(path.join(dir, '.env.example'), `# help\n${NAME}=""\nUPDATE_CHECK="on"\n`);
  writeEnvValue(path.join(dir, '.env'), NAME, 'new');
  assert.equal(fs.readFileSync(path.join(dir, '.env'), 'utf8'), `# help\n${NAME}="new"\nUPDATE_CHECK="on"\n`);

  const empty = tempDir();
  writeEnvValue(path.join(empty, '.env'), NAME, 'new');
  assert.equal(fs.readFileSync(path.join(empty, '.env'), 'utf8'), `${NAME}="new"\n`);
});
