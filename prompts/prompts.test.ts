/**
 * Snapshot tests for the grading prompt text (A2). They guard the exact prompt the model receives:
 * update a snapshot only on purpose (UPDATE_SNAPSHOTS=1) and list the text change in your PR.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ERROR_CLASSES } from '@contract/types';
import { matchSnapshot } from '../tools/snapshot';
import {
  buildTaskSkillsUserPrompt,
  buildTypedAnswerUserPrompt,
  getTaskSkillsSystemPrompt,
  getTypedAnswerSystemPrompt,
  undescribedErrorClasses,
} from './loader';

const snapshots = path.join(path.dirname(fileURLToPath(import.meta.url)), '__snapshots__');

const cases: { subject: 'math' | 'physics' | 'chemistry'; mathLevel?: 'pitka' | 'lyhyt' }[] = [
  { subject: 'math', mathLevel: 'pitka' },
  { subject: 'math', mathLevel: 'lyhyt' },
  { subject: 'math' },
  { subject: 'physics' },
  { subject: 'chemistry' },
];

for (const { subject, mathLevel } of cases) {
  for (const language of ['fi', 'en'] as const) {
    const name = `system-${subject}${subject === 'math' ? `-${mathLevel ?? 'none'}` : ''}-${language}`;
    test(`getTypedAnswerSystemPrompt: ${name}`, () => {
      matchSnapshot(path.join(snapshots, `${name}.txt`), getTypedAnswerSystemPrompt(subject, mathLevel, language));
    });
  }
}

const sample = {
  questionId: '2.1',
  questionText: '  Ratkaise yhtälö $x^2 - 5x + 6 = 0$.  ',
  maxScore: 12,
  answerText: '$x^2-5x+6=(x-2)(x-3)=0$, joten $x=2$ tai $x=3$.\n',
  hvpText: 'Tekijöihin jako (6 p.)\nRatkaisut $x=2$ ja $x=3$ (6 p.)',
  hvpVersion: 'Lopulliset',
  examTitle: 'FI – Matematiikka, pitkä oppimäärä, 19.3.2025',
};

test('buildTypedAnswerUserPrompt: without images', () => {
  matchSnapshot(path.join(snapshots, 'user-no-images.txt'), buildTypedAnswerUserPrompt({ ...sample, imageCount: 0 }));
});

test('buildTypedAnswerUserPrompt: with images', () => {
  matchSnapshot(path.join(snapshots, 'user-with-images.txt'), buildTypedAnswerUserPrompt({ ...sample, imageCount: 2 }));
});

test('buildTypedAnswerUserPrompt: minimal input with one image', () => {
  matchSnapshot(
    path.join(snapshots, 'user-minimal-one-image.txt'),
    buildTypedAnswerUserPrompt({ questionId: '5', questionText: '', answerText: '  ', hvpText: 'HVP', imageCount: 1 })
  );
});

// PT1: short math must not get the long-math exam structure.
const LONG_MATH_STRUCTURE = [
  'EXAMINATION STRUCTURE & TASK ALLOCATION (LONG MATHEMATICS)',
  '13 tasks',
  'Every task is normally worth 12 points',
  'ALWAYS follows this exact structure',
];

for (const language of ['fi', 'en'] as const) {
  test(`math lyhyt (${language}): no long-math exam structure`, () => {
    const prompt = getTypedAnswerSystemPrompt('math', 'lyhyt', language);
    for (const text of LONG_MATH_STRUCTURE) assert.ok(!prompt.includes(text), `lyhyt prompt contains "${text}"`);
    assert.ok(prompt.includes('(SHORT MATHEMATICS)'));
    assert.ok(prompt.includes('CURRENT YTL MATHEMATICS PRINCIPLES'));
  });
}

test('math pitka and math without a level: long-math structure, maximum score from the request', () => {
  for (const level of ['pitka', undefined] as const) {
    const prompt = getTypedAnswerSystemPrompt('math', level);
    assert.ok(prompt.includes('13 tasks'));
    assert.ok(prompt.includes('the request wins'));
    assert.ok(!prompt.includes('(SHORT MATHEMATICS)'));
  }
});

// PT2: no instructions that the JSON-only, tool-less grader can't follow.
const LEFTOVERS = ['Score: 13 / 15', 'Score: 18 / 20', 'code execution', 'web source', 'ALWAYS 15', 'ALWAYS 20'];

for (const { subject, mathLevel } of cases) {
  test(`${subject}${mathLevel ? ` ${mathLevel}` : ''}: no text score format, tool or web instructions`, () => {
    const prompt = getTypedAnswerSystemPrompt(subject, mathLevel);
    for (const text of LEFTOVERS) assert.ok(!prompt.includes(text), `prompt contains "${text}"`);
    assert.ok(!/ALWAYS (follows|\d)/.test(prompt), 'prompt states an exam structure as ALWAYS');
  });
}

test("physics: the request's maximum score wins over the 15 / 20 point structure", () => {
  const prompt = getTypedAnswerSystemPrompt('physics');
  assert.ok(prompt.includes('normally worth 15 points'));
  assert.ok(prompt.includes('normally worth 20 points'));
  assert.ok(prompt.includes('the request wins'));
});

// T4: the errorClassification values come from the contract's ERROR_CLASSES, in its order, nothing else.
for (const { subject, mathLevel } of cases) {
  test(`${subject}${mathLevel ? ` ${mathLevel}` : ''}: errorClassification lists exactly ERROR_CLASSES`, () => {
    const prompt = getTypedAnswerSystemPrompt(subject, mathLevel);

    const schema = /"errorClassification": "<([^>]*)>"/.exec(prompt);
    assert.ok(schema, 'output schema has no errorClassification line');
    assert.deepEqual(schema[1].split(' | '), [...ERROR_CLASSES]);

    const output = prompt.slice(prompt.lastIndexOf('\nOUTPUT\n'));
    const listed = [...output.matchAll(/^- (\w+)(?:: \S|$)/gm)]
      .map((m) => m[1])
      .filter((name) => (ERROR_CLASSES as readonly string[]).includes(name));
    assert.deepEqual(listed, [...ERROR_CLASSES], 'OUTPUT section lists each error class once, in order');

    assert.ok(prompt.includes('Use None only when the score equals the maximum score'));
  });
}

test('error-classes.md describes every value of ERROR_CLASSES', () => {
  assert.deepEqual(undescribedErrorClasses(), [], 'add a "<class>: <description>" line to prompts/error-classes.md');
});

// PT8: YTL's own rules for reading a mathematics HVP. The request holds only the task's criteria, so the prompt has them.
const MATH_SCORING_WORDS = [
  '"täsmälleen"',
  '"melko täsmälleen"',
  '"riippumaton"',
  '"yllä olevista riveistä riippumaton piste"',
  '"Johtopäätöksenä"',
  '"STOP"',
  '"[1 p.]"',
  '"Vastaus riittää"',
  '"Alkupiste"',
  '"max N p."',
];

for (const level of ['pitka', 'lyhyt', undefined] as const) {
  test(`math ${level ?? 'without a level'}: explains YTL's scoring words, precision and deductions (PT8)`, () => {
    const prompt = getTypedAnswerSystemPrompt('math', level);
    for (const word of MATH_SCORING_WORDS) assert.ok(prompt.includes(word), `prompt does not explain ${word}`);
    assert.ok(prompt.includes('one significant figure more or fewer than the answer in the HVP'));
    assert.ok(prompt.includes('STANDARD DEDUCTIONS'));
  });
}

test("math's scoring words stay out of the physics and chemistry prompts (PT8)", () => {
  for (const subject of ['physics', 'chemistry'] as const) {
    assert.ok(!getTypedAnswerSystemPrompt(subject).includes('täsmälleen'));
  }
});

test('physics: a wrong number of significant figures costs a point, it is not optional (PT8)', () => {
  const prompt = getTypedAnswerSystemPrompt('physics');
  assert.ok(prompt.includes('one point is deducted for each such answer'));
  assert.ok(!prompt.includes('may cause a one-point deduction'));
});

// PT6: YTL stops the points at a wrong central principle (ei-VSE); the prompt used to give follow-through credit there.
test('chemistry: a wrong central principle stops the points, other errors carry forward (PT6)', () => {
  const prompt = getTypedAnswerSystemPrompt('chemistry');
  assert.ok(prompt.includes('the points stop there'));
  for (const example of ['a stoichiometry error', 'the wrong limiting reactant', 'a wrong substance in the reaction']) {
    assert.ok(prompt.includes(example), `prompt does not name ${example}`);
  }
  assert.ok(prompt.includes('(VSE): later steps that are done correctly'));
  assert.ok(!prompt.includes('wrong but reasonable equation'));
});

test("chemistry: the request's maximum score wins over the 15 / 20 point structure (PT6)", () => {
  const prompt = getTypedAnswerSystemPrompt('chemistry');
  assert.ok(prompt.includes('normally worth 15 points'));
  assert.ok(prompt.includes('normally worth 20 points'));
  assert.ok(prompt.includes('the request wins'));
});

// PT4: the markers the extension writes into the answer text, and images it could not load.
test('every prompt explains the markers in the answer text (PT4)', () => {
  for (const { subject, mathLevel } of cases) {
    const prompt = getTypedAnswerSystemPrompt(subject, mathLevel);
    for (const marker of ['[kuva 1]', '[2.1]', '(tyhjä)']) assert.ok(prompt.includes(marker), `${subject}: ${marker}`);
  }
});

const threeImages = { ...sample, answerText: 'Kuvaaja [kuva 1], taulukko [kuva 2] ja rakenne [kuva 3]' };

test('buildTypedAnswerUserPrompt: says when an image is missing and the numbers may be off (PT4)', () => {
  const prompt = buildTypedAnswerUserPrompt({ ...threeImages, imageCount: 2 });
  assert.match(prompt, /The text marks 3 pasted images, but only 2 could be attached/);
  assert.match(prompt, /marker numbers may not match/);
  assert.match(prompt, /confidenceNotes how many images were missing/);
  assert.ok(!prompt.includes('The answer also contains'));
});

test('buildTypedAnswerUserPrompt: says when no image could be attached (PT4)', () => {
  const prompt = buildTypedAnswerUserPrompt({ ...sample, answerText: 'Katso [kuva 1]', imageCount: 0 });
  assert.match(prompt, /The text marks 1 pasted image, but none could be attached\./);
});

test('buildTypedAnswerUserPrompt: no warning when every marked image is attached (PT4)', () => {
  const prompt = buildTypedAnswerUserPrompt({ ...threeImages, imageCount: 3 });
  assert.match(prompt, /The answer also contains 3 pasted images, attached after this text in answer order/);
  assert.ok(!prompt.includes('could be attached'));
});

test('T28: the skill-labelling prompt per subject', () => {
  for (const subject of ['math', 'physics', 'chemistry'] as const) {
    matchSnapshot(path.join(snapshots, `task-skills-${subject}.txt`), getTaskSkillsSystemPrompt(subject));
  }
});

test("T28: a long task text keeps its end, where a subtask's own question is", () => {
  const long = `3 Shared ${'x'.repeat(5000)} 3.2 How large is the power?`;
  const prompt = buildTaskSkillsUserPrompt([
    { taskId: '1', text: ' Solve. ' },
    { taskId: '3.2', text: long },
  ]);
  assert.ok(prompt.startsWith('=== TASK 1 ===\nSolve.\n\n=== TASK 3.2 ===\n3 Shared x'));
  assert.ok(prompt.endsWith('3.2 How large is the power?'));
  assert.ok(prompt.length < 2200);
});
