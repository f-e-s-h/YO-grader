import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toGradingResult, toNumber } from './toGradingResult';
import type { GradeTypedAnswerParams } from './types';

const params: GradeTypedAnswerParams = {
  subject: 'math',
  questionId: '3',
  questionText: 'Derivoi f(x) = x^2.',
  maxScore: 6,
  answerText: "f'(x) = 2x",
  hvpText: 'Derivaatta oikein 6 p.',
  language: 'fi',
};

function criterion(pointsAllocated: unknown, pointsEarned: unknown, status = 'partial') {
  return { criterion: 'c', pointsAllocated, pointsEarned, status, feedback: 'f' };
}

test('toNumber reads numbers and numeric strings only', () => {
  assert.equal(toNumber(4), 4);
  assert.equal(toNumber('4'), 4);
  assert.equal(toNumber(' 2.5 '), 2.5);
  assert.equal(toNumber('1,5'), 1.5);
  assert.equal(toNumber(''), undefined);
  assert.equal(toNumber('neljä'), undefined);
  assert.equal(toNumber(null), undefined);
  assert.equal(toNumber(Number.NaN), undefined);
});

test('L3: string numbers are coerced in the score and the criteria', () => {
  const result = toGradingResult(
    { score: '4', confidence: 'High', criteriaChecklist: [criterion('2', '2'), criterion('4', '2')] },
    params,
    'raw'
  );
  assert.equal(result.totalScore, 4);
  assert.equal(result.tasks[0].score, 4);
  const [a, b] = result.tasks[0].criteriaChecklist!;
  assert.deepEqual([a.pointsAllocated, a.pointsEarned, a.status], [2, 2, 'passed']);
  assert.deepEqual([b.pointsAllocated, b.pointsEarned, b.status], [4, 2, 'partial']);
  assert.equal(result.confidence, 'High');
  assert.equal(result.confidenceNotes, undefined);
});

test('L3: each criterion is clamped to 0..pointsAllocated', () => {
  const result = toGradingResult(
    { score: 4, criteriaChecklist: [criterion(2, 5), criterion(4, -1, 'passed'), criterion(2, 'x', 'passed')] },
    params,
    'raw'
  );
  const earned = result.tasks[0].criteriaChecklist!.map((c) => [c.pointsEarned, c.status]);
  assert.deepEqual(earned, [
    [2, 'passed'],
    [0, 'missed'],
    [0, 'missed'],
  ]);
});

test('L3: over-allocation is clamped, then the sum is used and confidence drops to Medium', () => {
  // The model gave 6/6 with a criterion over its allocation: clamped, the criteria add up to 4.
  const result = toGradingResult(
    { score: 6, confidence: 'High', criteriaChecklist: [criterion(2, 4), criterion(4, 2)] },
    params,
    'raw'
  );
  assert.equal(result.totalScore, 4);
  assert.equal(result.confidence, 'Medium');
  assert.match(result.confidenceNotes!, /kriteerien pisteet ovat yhteensä 4, mutta malli antoi 6/);
});

test('L3: a sum mismatch uses the sum, keeps Low confidence, and appends to the notes', () => {
  const result = toGradingResult(
    {
      score: 2,
      confidence: 'Low',
      confidenceNotes: 'Handwriting was hard to read.',
      criteriaChecklist: [criterion(3, 3), criterion(3, 1.5)],
    },
    { ...params, language: 'en' },
    'raw'
  );
  assert.equal(result.totalScore, 4.5);
  assert.equal(result.tasks[0].score, 4.5);
  assert.equal(result.confidence, 'Low');
  assert.equal(
    result.confidenceNotes,
    'Handwriting was hard to read. Score corrected: the criteria add up to 4.5 points, but the model gave 2.'
  );
});

test('L3: a criteria sum above maxScore is still clamped to maxScore', () => {
  const result = toGradingResult({ score: 5, criteriaChecklist: [criterion(4, 4), criterion(4, 4)] }, params, 'raw');
  assert.equal(result.totalScore, 6);
  assert.equal(result.confidence, 'Medium');
});

test('L3: float noise in the sum is not a mismatch', () => {
  const result = toGradingResult(
    { score: 0.3, criteriaChecklist: [criterion(1, 0.1), criterion(1, 0.2)] },
    params,
    'raw'
  );
  assert.equal(result.confidence, 'High');
  assert.equal(result.confidenceNotes, undefined);
});

test('without a checklist the score is coerced and clamped as before', () => {
  assert.equal(toGradingResult({ score: '9' }, params, 'raw').totalScore, 6);
  assert.equal(toGradingResult({ score: -2 }, params, 'raw').totalScore, 0);
  assert.equal(toGradingResult({ score: 'n/a' }, params, 'raw').totalScore, 0);
  assert.equal(toGradingResult({ tasks: [{ score: 3 }] }, params, 'raw').totalScore, 3);
});

test('the task keeps the exam task id, defaults its text and canonicalizes skills', () => {
  const result = toGradingResult({ score: 6, skills: ['derivaatta'] }, { ...params, examTitle: 'Kevät 2025' }, 'raw');
  assert.equal(result.taskLabel, 'Kevät 2025 · 3');
  assert.equal(result.tasks[0].taskId, '3');
  assert.equal(result.tasks[0].status, 'completed');
  assert.equal(result.tasks[0].pointsLostExplanation, 'None. All criteria fulfilled.');
  assert.ok(result.tasks[0].skills.length >= 1);
  assert.equal(result.rawReport, 'raw');
});

test('T1: the answer, task text, HVP and image count are kept; image data never is', () => {
  const image = { mimeType: 'image/png', dataBase64: 'SECRET_IMAGE_BYTES' };
  const result = toGradingResult(
    { score: 6 },
    { ...params, hvpVersion: 'Lopulliset', answerImages: [image, image] },
    'raw'
  );
  assert.deepEqual(result.submission, {
    answerText: "f'(x) = 2x",
    questionText: 'Derivoi f(x) = x^2.',
    hvpText: 'Derivaatta oikein 6 p.',
    hvpVersion: 'Lopulliset',
    imageCount: 2,
    pageMaxScore: 6,
  });
  assert.ok(!JSON.stringify(result).includes('SECRET_IMAGE_BYTES'));
  assert.equal(toGradingResult({ score: 6 }, params, 'raw').submission!.imageCount, 0);
});

test('0.2.1: pageMaxScore is the max points the page sent, and left out when it sent none', () => {
  assert.equal(toGradingResult({ score: 4 }, params, 'raw').submission!.pageMaxScore, 6);
  const withoutPage = toGradingResult(
    { tasks: [{ score: 4, maxScore: 4 }] },
    { ...params, maxScore: undefined },
    'raw'
  );
  assert.ok(!('pageMaxScore' in withoutPage.submission!));
  assert.equal(withoutPage.maxScore, 4);
});

test('T3: grader is set when given and left out when not', () => {
  const grader = { provider: 'Gemini' as const, model: 'gemini-2.5-flash', durationMs: 1234 };
  assert.deepEqual(toGradingResult({ score: 6 }, params, 'raw', grader).grader, grader);
  assert.equal('grader' in toGradingResult({ score: 6 }, params, 'raw'), false);
});

test('T4: the error type is normalized; a missing one is None at full points, else other', () => {
  const errorOf = (t: object) => toGradingResult(t, params, 'raw').tasks[0].errorClassification;
  assert.equal(errorOf({ score: 3, errorClassification: 'Calculation error' }), 'calculation_error');
  assert.equal(errorOf({ score: 3, errorClassification: 'sign_mistake' }), 'other');
  assert.equal(errorOf({ score: 6, errorClassification: 'None' }), 'None');
  assert.equal(errorOf({ score: 6 }), 'None');
  assert.equal(errorOf({ score: 3 }), 'other');
});

test('T4: the error type agrees with the saved score, also after the criteria sum overrides the model', () => {
  const errorOf = (t: object) => toGradingResult(t, params, 'raw').tasks[0].errorClassification;
  // The model says 6/6 and None, but its criteria add up to 4: points were lost, so the type can't be None.
  assert.equal(
    errorOf({ score: 6, errorClassification: 'None', criteriaChecklist: [criterion(3, 3), criterion(3, 1)] }),
    'other'
  );
  // The model says None although it took points.
  assert.equal(errorOf({ score: 3, errorClassification: 'None' }), 'other');
  // Full points: nothing was lost, so no error type, whatever the model wrote.
  assert.equal(errorOf({ score: 6, errorClassification: 'precision_error' }), 'None');
  assert.equal(
    errorOf({ score: 4, errorClassification: 'units_error', criteriaChecklist: [criterion(3, 3), criterion(3, 3)] }),
    'None'
  );
  // A real error type on a score that lost points is kept.
  assert.equal(errorOf({ score: 4, errorClassification: 'units_error' }), 'units_error');
});
