import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ERROR_CLASSES } from '@contract/types';
import { normalizeErrorClass } from './errorClass';

test('T4: every ERROR_CLASSES value maps to itself, None included', () => {
  for (const c of ERROR_CLASSES) assert.equal(normalizeErrorClass(c), c);
});

test('T4: case, spaces and hyphens are forgiven', () => {
  assert.equal(normalizeErrorClass('none'), 'None');
  assert.equal(normalizeErrorClass(' NONE '), 'None');
  assert.equal(normalizeErrorClass('Calculation error'), 'calculation_error');
  assert.equal(normalizeErrorClass('units-error'), 'units_error');
});

test('T4: unknown values, empty strings and non-strings become other', () => {
  assert.equal(normalizeErrorClass('laskuvirhe'), 'other');
  assert.equal(normalizeErrorClass('sign_error'), 'other');
  assert.equal(normalizeErrorClass(''), 'other');
  assert.equal(normalizeErrorClass(3), 'other');
  assert.equal(normalizeErrorClass(null), 'other');
});
