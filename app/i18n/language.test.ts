import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fi } from './fi';
import { en } from './en';
import { LANGUAGE_STORAGE_KEY, loadLanguage, saveLanguage } from './language';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (key: string) => (key in data ? data[key] : null),
    setItem: (key: string, value: string) => {
      data[key] = value;
    },
  };
}

test('Finnish is the default language', () => {
  assert.equal(loadLanguage(undefined), 'fi');
  assert.equal(loadLanguage(memoryStorage()), 'fi');
  assert.equal(loadLanguage(memoryStorage({ [LANGUAGE_STORAGE_KEY]: 'sv' })), 'fi');
  const blocked = {
    getItem: () => {
      throw new Error('SecurityError');
    },
  };
  assert.equal(loadLanguage(blocked), 'fi');
});

test('the chosen language is kept in storage', () => {
  const storage = memoryStorage();
  saveLanguage(storage, 'en');
  assert.equal(loadLanguage(storage), 'en');
});

/** Every key path of a messages object, with arrays counted by length. */
function shape(value: unknown, prefix = ''): string[] {
  if (Array.isArray(value)) return [`${prefix}[${value.length}]`];
  if (value && typeof value === 'object')
    return Object.entries(value).flatMap(([key, v]) => shape(v, prefix ? `${prefix}.${key}` : key));
  return [`${prefix}:${typeof value}`];
}

test('fi and en have the same keys, and no string is empty', () => {
  assert.deepEqual(shape(en), shape(fi));
  const strings = (value: unknown): string[] =>
    typeof value === 'string'
      ? [value]
      : value && typeof value === 'object'
        ? Object.values(value).flatMap(strings)
        : [];
  for (const s of [...strings(fi), ...strings(en)]) assert.notEqual(s.trim(), '');
});
