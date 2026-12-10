import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTypedAnswerBody, MAX_TYPED_ANSWER_IMAGES } from './parseTypedAnswerBody';

const valid = {
  subject: 'physics',
  questionId: '5',
  questionText: 'Laske nopeus.',
  answerText: 'v = s / t = 2 m/s',
  hvpText: 'Oikea vastaus 2 m/s.',
};

test('a valid body becomes grading params with defaults', () => {
  const params = parseTypedAnswerBody(valid);
  assert.equal(typeof params, 'object');
  assert.deepEqual(params, {
    subject: 'physics',
    mathLevel: undefined,
    language: 'fi',
    source: undefined,
    examKey: undefined,
    examTitle: undefined,
    questionId: '5',
    questionText: 'Laske nopeus.',
    maxScore: undefined,
    answerText: 'v = s / t = 2 m/s',
    answerImages: [],
    hvpText: 'Oikea vastaus 2 m/s.',
    hvpVersion: undefined,
  });
});

test('optional fields are read, trimmed and limited', () => {
  const params = parseTypedAnswerBody({
    ...valid,
    subject: 'math',
    mathLevel: 'lyhyt',
    language: 'en',
    source: 'valkolakki',
    examKey: '  valkolakki:math/2025 ',
    maxScore: '12',
    questionId: 'x'.repeat(100),
    hvpVersion: 'Lopulliset',
  });
  assert.ok(typeof params === 'object');
  assert.equal(params.mathLevel, 'lyhyt');
  assert.equal(params.language, 'en');
  assert.equal(params.source, 'valkolakki');
  assert.equal(params.examKey, 'valkolakki:math/2025');
  assert.equal(params.maxScore, 12);
  assert.equal(params.questionId.length, 40);
  assert.equal(params.hvpVersion, 'Lopulliset');
});

test('unknown values fall back instead of passing through', () => {
  const params = parseTypedAnswerBody({ ...valid, mathLevel: 'keski', language: 'sv', source: 'other', maxScore: -3 });
  assert.ok(typeof params === 'object');
  assert.equal(params.mathLevel, undefined);
  assert.equal(params.language, 'fi');
  assert.equal(params.source, undefined);
  assert.equal(params.maxScore, undefined);
});

test('rejects a missing body, a bad subject and missing required fields', () => {
  assert.equal(parseTypedAnswerBody(null), 'Request body must be JSON.');
  assert.match(parseTypedAnswerBody({ ...valid, subject: 'biology' }) as string, /Unsupported subject "biology"/);
  assert.match(parseTypedAnswerBody({ ...valid, hvpText: '  ' }) as string, /hvpText is required/);
  assert.equal(parseTypedAnswerBody({ ...valid, questionId: '' }), 'questionId is required.');
  assert.equal(parseTypedAnswerBody({ ...valid, answerText: '' }), 'The answer is empty: nothing to grade.');
});

test('images: an image-only answer is fine; bad or too many images are rejected', () => {
  const image = { mimeType: 'image/png', dataBase64: 'AAAA', extra: 'dropped' };
  const params = parseTypedAnswerBody({ ...valid, answerText: '', answerImages: [image] });
  assert.ok(typeof params === 'object');
  assert.deepEqual(params.answerImages, [{ mimeType: 'image/png', dataBase64: 'AAAA' }]);

  assert.match(
    parseTypedAnswerBody({ ...valid, answerImages: [{ mimeType: 'image/svg+xml', dataBase64: 'AA' }] }) as string,
    /Each answer image needs/
  );
  const tooMany = Array.from({ length: MAX_TYPED_ANSWER_IMAGES + 1 }, () => image);
  assert.match(parseTypedAnswerBody({ ...valid, answerImages: tooMany }) as string, /Too many images \(9\)/);
});
