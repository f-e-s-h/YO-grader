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
    { score: 0.3, criteriaChecklist: [criterion(3, 0.1), criterion(3, 0.2)] },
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
  assert.equal(result.tasks[0].pointsLostExplanation, 'Ei pistevähennyksiä.');
  assert.ok(result.tasks[0].skills.length >= 1);
  assert.equal(result.rawReport, 'raw');
});

test('L19: skill tags are mapped, unmappable ones dropped, a missing performance follows the score', () => {
  const skillsOf = (skills: unknown) =>
    toGradingResult(
      { score: 3, taskTitle: 'Induktiolaki', skills },
      { ...params, subject: 'physics', maxScore: 6 },
      'raw'
    ).tasks[0].skills;

  assert.deepEqual(
    skillsOf([
      { skill: 'electromagnetic induction', performance: 'strong' },
      { skill: 'differential equations', performance: 'weak' },
      'optics',
      { skill: 'magnetism', performance: 'weak' },
      null,
    ]),
    [
      { skill: 'magnetism', performance: 'weak' },
      { skill: 'optics', performance: 'adequate' },
    ]
  );
  // No tag maps: one skill inferred from the task's text, rated by the score.
  const inferred = [{ skill: 'magnetism', performance: 'adequate' }];
  assert.deepEqual(skillsOf([{ skill: 'differential equations', performance: 'weak' }]), inferred);
  assert.deepEqual(skillsOf('optics'), inferred);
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
    language: 'fi',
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

/** The model's reply for a task with two subtasks (5.1 for 4 p., 5.2 for 8 p.), as in a real bug report. */
function twoSubtasks(overrides: { first?: object; second?: object } = {}) {
  return {
    taskLabel: '5 Summan arviointi',
    totalScore: 12,
    maxScore: 12,
    confidence: 'High',
    tasks: [
      {
        taskId: '5.1',
        taskTitle: 'Epäyhtälön todistus',
        score: 4,
        maxScore: 4,
        skills: [
          { skill: 'algebra', performance: 'strong' },
          { skill: 'proof_and_reasoning', performance: 'strong' },
        ],
        criteriaChecklist: [criterion(1, 1), criterion(1, 1), criterion(2, 2)],
        whatIsCorrect: 'Epäyhtälö todistettu.',
        pointsLostExplanation: 'Täydet pisteet.',
        errorClassification: 'None',
        correctApproach: 'Kerrotaan nimittäjillä.',
        alternativePaths: 'Arvioidaan termeittäin.',
        ...overrides.first,
      },
      {
        taskId: '5.2',
        taskTitle: 'Summan arviointi',
        score: 8,
        maxScore: 8,
        skills: [
          { skill: 'algebra', performance: 'strong' },
          { skill: 'proof_and_reasoning', performance: 'strong' },
        ],
        criteriaChecklist: [
          criterion(2, 2),
          criterion(1, 1),
          criterion(1, 1),
          criterion(2, 2),
          criterion(1, 1),
          criterion(1, 1),
        ],
        whatIsCorrect: 'Geometrinen summa laskettu oikein.',
        pointsLostExplanation: 'Täydet pisteet.',
        errorClassification: 'None',
        correctApproach: 'Lasketaan geometrinen summa.',
        ...overrides.second,
      },
    ],
  };
}

const task5: GradeTypedAnswerParams = { ...params, questionId: '5', maxScore: 12 };

test('every subtask counts: 5.1 (4/4) and 5.2 (8/8) save as 12/12, not 4/12', () => {
  const result = toGradingResult(twoSubtasks(), task5, 'raw');
  assert.equal(result.totalScore, 12);
  assert.equal(result.maxScore, 12);
  assert.equal(result.tasks.length, 1);
  const [task] = result.tasks;
  assert.equal(task.taskId, '5');
  assert.equal(task.score, 12);
  assert.equal(task.maxScore, 12);
  assert.equal(task.errorClassification, 'None');
  assert.equal(result.confidence, 'High');
  assert.equal(result.confidenceNotes, undefined);
  assert.equal(task.criteriaChecklist!.length, 9);
  assert.deepEqual(
    task.criteriaChecklist!.map((c) => c.criterion.split(':')[0]),
    ['5.1', '5.1', '5.1', '5.2', '5.2', '5.2', '5.2', '5.2', '5.2']
  );
  assert.equal(task.taskTitle, 'Epäyhtälön todistus · Summan arviointi');
  assert.equal(task.whatIsCorrect, '**5.1:** Epäyhtälö todistettu.\n\n**5.2:** Geometrinen summa laskettu oikein.');
  assert.equal(task.correctApproach, '**5.1:** Kerrotaan nimittäjillä.\n\n**5.2:** Lasketaan geometrinen summa.');
  assert.equal(task.alternativePaths, '**5.1:** Arvioidaan termeittäin.');
  assert.deepEqual(
    task.skills.map((s) => [s.skill, s.performance]),
    [
      ['algebra', 'strong'],
      ['proof_and_reasoning', 'strong'],
    ]
  );
});

test('subtasks: the max points are their sum when the page sent none', () => {
  const result = toGradingResult(twoSubtasks(), { ...task5, maxScore: undefined }, 'raw');
  assert.equal(result.maxScore, 12);
  assert.equal(result.totalScore, 12);
});

test('subtasks: points lost in one subtask, its error type and the weakest skill performance are kept', () => {
  const result = toGradingResult(
    twoSubtasks({
      second: {
        score: 5,
        skills: [{ skill: 'algebra', performance: 'adequate' }],
        criteriaChecklist: [
          criterion(2, 2),
          criterion(1, 1),
          criterion(1, 1),
          criterion(2, 0),
          criterion(1, 1),
          criterion(1, 0),
        ],
        pointsLostExplanation: 'Summakaavaan sijoitus puuttuu.',
        errorClassification: 'incomplete',
      },
    }),
    task5,
    'raw'
  );
  assert.equal(result.totalScore, 9);
  assert.equal(result.confidence, 'High');
  const [task] = result.tasks;
  assert.equal(task.errorClassification, 'incomplete');
  assert.equal(task.pointsLostExplanation, '**5.1:** Täydet pisteet.\n\n**5.2:** Summakaavaan sijoitus puuttuu.');
  assert.equal(task.skills.find((s) => s.skill === 'algebra')!.performance, 'adequate');
});

test('subtasks: the criteria check runs per subtask and the note gives the totals', () => {
  // 5.2 says 8 but its criteria add up to 6: the saved score is 4 + 6.
  const result = toGradingResult(
    twoSubtasks({
      second: {
        criteriaChecklist: [
          criterion(2, 2),
          criterion(1, 1),
          criterion(1, 1),
          criterion(2, 0),
          criterion(1, 1),
          criterion(1, 1),
        ],
      },
    }),
    task5,
    'raw'
  );
  assert.equal(result.totalScore, 10);
  assert.equal(result.confidence, 'Medium');
  assert.match(result.confidenceNotes!, /kriteerien pisteet ovat yhteensä 10, mutta malli antoi 12/);
  assert.equal(result.tasks[0].errorClassification, 'other');
});

test('subtasks: a criterion that already names its subtask is not prefixed again, and the sum is clamped', () => {
  const result = toGradingResult(
    {
      tasks: [
        { taskId: '5.1', score: 4, criteriaChecklist: [{ ...criterion(4, 4), criterion: '5.1 Avaus' }] },
        { score: 10, criteriaChecklist: [criterion(10, 10)] },
      ],
    },
    task5,
    'raw'
  );
  assert.equal(result.totalScore, 12);
  assert.deepEqual(
    result.tasks[0].criteriaChecklist!.map((c) => c.criterion),
    ['5.1 Avaus', '5.2: c']
  );
});

test('L9: a text the model left out gets a default in the feedback language, with no English in a Finnish grade', () => {
  const texts = (score: number, language?: 'fi' | 'en') => {
    const { whatIsCorrect, pointsLostExplanation, correctApproach } = toGradingResult(
      { score },
      { ...params, language },
      'raw'
    ).tasks[0];
    return [whatIsCorrect, pointsLostExplanation, correctApproach];
  };
  const correctFi = 'Malli ei kertonut, mikä vastauksessa meni oikein.';
  assert.deepEqual(texts(6, 'fi'), [correctFi, 'Ei pistevähennyksiä.', '']);
  assert.deepEqual(texts(3, 'fi'), [correctFi, 'Malli ei perustellut pistevähennyksiä.', '']);
  assert.deepEqual(texts(3), texts(3, 'fi'), 'Finnish is the default, as in the prompt');
  const correctEn = "The model didn't say what is correct in the answer.";
  assert.deepEqual(texts(6, 'en'), [correctEn, 'No points lost.', '']);
  assert.deepEqual(texts(3, 'en'), [correctEn, "The model didn't explain the lost points.", '']);
});

test('L10: criteria worth 14 points on a 12-point task lower the confidence, with a note; the points stay', () => {
  const reply = { score: 9, confidence: 'High', criteriaChecklist: [criterion(8, 6), criterion(6, 3)] };
  const fi = toGradingResult(reply, { ...params, maxScore: 12 }, 'raw');
  assert.equal(fi.confidence, 'Medium');
  assert.equal(fi.confidenceNotes, 'Kriteerit ovat yhteensä 14 pisteen arvoiset, mutta maksimi on 12.');
  assert.deepEqual([fi.totalScore, fi.maxScore], [9, 12]);
  assert.deepEqual(
    fi.tasks[0].criteriaChecklist!.map((c) => [c.pointsAllocated, c.pointsEarned]),
    [
      [8, 6],
      [6, 3],
    ]
  );
  const en = toGradingResult(reply, { ...params, maxScore: 12, language: 'en' }, 'raw');
  assert.equal(en.confidenceNotes, 'The criteria are worth 14 points in total, but the maximum is 12.');
});

test('L10: too few allocated points count too; Low stays Low and earlier notes are kept', () => {
  const result = toGradingResult(
    { score: 2, confidence: 'Low', confidenceNotes: 'Kuva on epäselvä.', criteriaChecklist: [criterion(4, 2)] },
    params,
    'raw'
  );
  assert.equal(result.confidence, 'Low');
  assert.equal(
    result.confidenceNotes,
    'Kuva on epäselvä. Kriteerit ovat yhteensä 4 pisteen arvoiset, mutta maksimi on 6.'
  );
});

test('L10: float noise in the allocated points, or no criteria at all, is not a mismatch', () => {
  const noisy = { score: 0.3, criteriaChecklist: [criterion(0.1, 0.1), criterion(0.2, 0.2)] };
  assert.equal(toGradingResult(noisy, { ...params, maxScore: 0.3 }, 'raw').confidence, 'High');
  assert.equal(toGradingResult({ score: 3, criteriaChecklist: [] }, params, 'raw').confidence, 'High');
  assert.equal(toGradingResult({ score: 3 }, params, 'raw').confidence, 'High');
});

test('L10: each subtask is checked against its own maximum, even when the total fits', () => {
  // 5.1 has 6 points of criteria for 4 p. and 5.2 has 6 for 8 p.: 12 together, as the task's maximum.
  const result = toGradingResult(
    twoSubtasks({
      first: { criteriaChecklist: [criterion(4, 4), criterion(2, 0)] },
      second: { score: 6, criteriaChecklist: [criterion(6, 6)] },
    }),
    task5,
    'raw'
  );
  assert.equal(result.totalScore, 10);
  assert.equal(result.confidence, 'Medium');
  assert.equal(
    result.confidenceNotes,
    'Kohdan 5.1 kriteerit ovat yhteensä 6 pisteen arvoiset, mutta maksimi on 4. ' +
      'Kohdan 5.2 kriteerit ovat yhteensä 6 pisteen arvoiset, mutta maksimi on 8.'
  );
});

test('L10: a subtask without criteria counts as its own maximum in the total', () => {
  const withoutFirst = twoSubtasks({ first: { criteriaChecklist: undefined } });
  assert.equal(toGradingResult(withoutFirst, task5, 'raw').confidence, 'High');
  const wrongTotal = toGradingResult(withoutFirst, { ...task5, maxScore: 14 }, 'raw');
  assert.equal(wrongTotal.confidence, 'Medium');
  assert.match(wrongTotal.confidenceNotes!, /yhteensä 12 pisteen arvoiset, mutta maksimi on 14/);
});

test('T17: the math level and the language are kept for a regrade', () => {
  const s = toGradingResult({ score: 6 }, { ...params, mathLevel: 'lyhyt', language: 'en' }, 'raw').submission!;
  assert.deepEqual([s.mathLevel, s.language], ['lyhyt', 'en']);
});
