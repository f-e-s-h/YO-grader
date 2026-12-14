/** errorClassLabel and toErrorClass (T4). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ERROR_CLASSES } from '@contract/types';
import { ERROR_CLASS_LABELS, errorClassLabel, toErrorClass } from './errorClasses';

test('every ErrorClass has a distinct Finnish and English label', () => {
  assert.deepEqual(Object.keys(ERROR_CLASS_LABELS).sort(), [...ERROR_CLASSES].sort());
  for (const language of ['fi', 'en'] as const) {
    const labels = ERROR_CLASSES.map((c) => errorClassLabel(c, language));
    assert.ok(labels.every((l) => l.trim().length > 0 && !l.includes('_')));
    assert.equal(new Set(labels).size, ERROR_CLASSES.length);
  }
  assert.equal(errorClassLabel('calculation_error', 'fi'), 'Laskuvirhe');
  assert.equal(errorClassLabel('calculation_error', 'en'), 'Calculation error');
  assert.equal(errorClassLabel('None', 'fi'), 'Ei virheitä');
  assert.equal(errorClassLabel('units_error', 'en'), 'Units error');
});

test('unknown codes get the "other" label', () => {
  for (const code of ['sign_error', '', '   ', undefined, null, 42, {}]) {
    assert.equal(toErrorClass(code), 'other');
    assert.equal(errorClassLabel(code, 'fi'), 'Muu virhe');
    assert.equal(errorClassLabel(code, 'en'), 'Other error');
  }
});

test('toErrorClass forgives case, spaces and hyphens', () => {
  for (const c of ERROR_CLASSES) assert.equal(toErrorClass(c), c);
  assert.equal(toErrorClass('none'), 'None');
  assert.equal(toErrorClass(' NONE '), 'None');
  assert.equal(toErrorClass('Calculation error'), 'calculation_error');
  assert.equal(toErrorClass('units-error'), 'units_error');
  assert.equal(toErrorClass('Missing Justification'), 'missing_justification');
  assert.equal(errorClassLabel('Reasoning Error', 'fi'), 'Päättelyvirhe');
});
