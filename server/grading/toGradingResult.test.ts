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
