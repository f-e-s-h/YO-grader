/**
 * Snapshot tests for the grading prompt text (A2). They guard the exact prompt the model receives:
 * update a snapshot only on purpose (UPDATE_SNAPSHOTS=1) and list the text change in your PR.
 */
import { test } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchSnapshot } from '../tools/snapshot';
import { buildTypedAnswerUserPrompt, getTypedAnswerSystemPrompt } from '../server/gradingPrompts';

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
