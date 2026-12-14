import { ERROR_CLASSES, type ErrorClass } from '@contract/types';

/**
 * T4: maps a model's (or an old grade's) error type to one of `ERROR_CLASSES`. Case, surrounding space, and
 * spaces or hyphens instead of underscores are forgiven ("Calculation error" → `calculation_error`, "none" →
 * `None`); anything else, an empty string or a non-string becomes `other`.
 */
export function normalizeErrorClass(value: unknown): ErrorClass {
  if (typeof value !== 'string') return 'other';
  const key = value
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  return ERROR_CLASSES.find((c) => c.toLowerCase() === key) ?? 'other';
}
