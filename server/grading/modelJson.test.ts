import { test } from 'node:test';
import assert from 'node:assert/strict';
import { robustJsonParse } from './modelJson';

test('robustJsonParse reads plain JSON', () => {
  assert.deepEqual(robustJsonParse('{"score": 4}'), { score: 4 });
});

test('robustJsonParse strips code fences', () => {
  assert.deepEqual(robustJsonParse('```json\n{"score": 4}\n```'), { score: 4 });
  assert.deepEqual(robustJsonParse('```\n[1, 2]\n```'), [1, 2]);
});

test('robustJsonParse finds the JSON inside surrounding text', () => {
  assert.deepEqual(robustJsonParse('Here is the grade:\n{"score": 4, "ok": true}\nThanks!'), { score: 4, ok: true });
});

test('robustJsonParse drops trailing commas', () => {
  assert.deepEqual(robustJsonParse('{"a": [1, 2,], "b": 3,}'), { a: [1, 2], b: 3 });
});

test('robustJsonParse closes a truncated object , keeping the cut-off string', () => {
  assert.deepEqual(robustJsonParse('{"score": 4, "tasks": [{"taskId": "1", "feedback": "Hyvä vas'), {
    score: 4,
    tasks: [{ taskId: '1', feedback: 'Hyvä vas' }],
  });
});

test('robustJsonParse throws when there is no JSON at all', () => {
  assert.throws(() => robustJsonParse('no json here'), /Unable to extract valid JSON/);
});
