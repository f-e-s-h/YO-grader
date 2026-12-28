import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

/** The settings file: `.env` in the folder the server runs in (`app\.env` in the portable build). */
export const ENV_FILE = path.join(process.cwd(), '.env');

/**
 * T12: whether `value` can be an API key: printable ASCII without spaces, quotes, `#` or a backslash. That keeps a
 * pasted text from adding lines or other settings to `.env`, and a stray character from breaking the request header.
 */
export function isApiKeyText(value: string): boolean {
  return value.length <= 512 && /^[\x21-\x7e]+$/.test(value) && !/["'`#\\]/.test(value);
}

/**
 * Sets `name` in the text of a `.env` file to `value` ("" clears it). Every other line, comment and line ending stays
 * as it is. A repeated line gets the same value, so no old key is left behind; a missing one is added at the end.
 */
export function setEnvValue(text: string, name: string, value: string): string {
  // The value: quoted (also over several lines, when a key was pasted with a line break), or the rest of the line up
  // to a comment. No "=" inside a quoted value: a missing end quote must not swallow the settings after it.
  const line = new RegExp(
    `^((?:\\uFEFF|\\xEF\\xBB\\xBF)?[ \\t]*(?:export[ \\t]+)?${name}[ \\t]*=[ \\t]*)` +
      `(?:"[^"=]*"|'[^'=]*'|\`[^\`=]*\`|[^#\\r\\n]*?)(?=[ \\t]*(?:#|$))`,
    'gm'
  );
  let found = false;
  const next = text.replace(line, (_match, start: string) => {
    found = true;
    return `${start}"${value}"`;
  });
  if (found) return next;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  return `${text}${text && !text.endsWith('\n') ? eol : ''}${name}="${value}"${eol}`;
}

/**
 * Writes one setting into the `.env` file through a temporary file and a rename, so a crash never leaves half a file.
 * Without a `.env`, it starts from `.env.example`. Throws, and leaves the file alone, when the result wouldn't read
 * back as `value`.
 */
export function writeEnvValue(file: string, name: string, value: string): void {
  const exists = fs.existsSync(file);
  const target = exists ? fs.realpathSync(file) : file;
  const example = `${file}.example`;
  const source = exists ? target : fs.existsSync(example) ? example : undefined;
  // latin1 keeps every byte of the other lines, whatever encoding an editor saved them in.
  const next = setEnvValue(source ? fs.readFileSync(source, 'latin1') : '', name, value);
  if (dotenv.parse(Buffer.from(next, 'latin1'))[name] !== value) {
    throw new Error(`${path.basename(file)} has a ${name} line that can't be changed automatically.`);
  }
  const temp = `${target}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(temp, next, { encoding: 'latin1', mode: exists ? fs.statSync(target).mode : 0o600 });
    fs.renameSync(temp, target);
  } catch (error) {
    fs.rmSync(temp, { force: true });
    throw error;
  }
}
