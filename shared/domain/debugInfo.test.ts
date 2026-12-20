import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RevisionGradingResult } from '@contract/types';
import { formatDebugInfo, modelMaxScore } from './debugInfo';

const grade: RevisionGradingResult = {
  id: 'rev_1',
  createdAt: '2026-12-15T10:00:00.000Z',
  subject: 'math',
  source: 'valkolakki',
  examTitle: 'Pitkä matematiikka, kevät 2024',
  examKey: 'matematiikka-pitka/2024-kevat',
  taskLabel: 'Pitkä matematiikka, kevät 2024 · 5',
  totalScore: 4,
  maxScore: 4,
  confidence: 'High',
  tasks: [
    {
      taskId: '5',
      score: 4,
      maxScore: 4,
      status: 'completed',
      skills: [],
      criteriaChecklist: [
        { criterion: 'Derivaatta oikein', pointsAllocated: 2, pointsEarned: 2, status: 'passed', feedback: 'Hyvä.' },
        { criterion: 'Ääriarvot', pointsAllocated: 2, pointsEarned: 2, status: 'passed', feedback: '' },
      ],
      whatIsCorrect: 'Kaikki',
      correctApproach: '',
    },
  ],
  rawReport: 'Here you go:\n```json\n{"tasks":[{"score":4,"maxScore":"4"}],"confidence":"High"}\n```',
  submission: { answerText: "f'(x) = 2x", questionText: 'Tehtävä 5 (12 p.)', hvpText: 'a) 4 p.', imageCount: 1 },
  grader: { provider: 'DeepSeek', model: 'deepseek-v4-pro', durationMs: 12300 },
};

test('modelMaxScore: reads the fenced JSON reply, string numbers too', () => {
  assert.equal(modelMaxScore(grade.rawReport), 4);
  assert.equal(modelMaxScore('{"maxScore": 12}'), 12);
  // A task graded as subtasks: every entry counts, not just the first.
  assert.equal(modelMaxScore('{"maxScore": 12, "tasks": [{"maxScore": 4}, {"maxScore": "8"}]}'), 12);
  assert.equal(modelMaxScore('{"tasks": [{"maxScore": 4}, {"maxScore": 8}]}'), 12);
  // A subtask without max points: the reply's own maxScore.
  assert.equal(modelMaxScore('{"maxScore": 12, "tasks": [{"maxScore": 4}, {}]}'), 12);
  assert.equal(modelMaxScore('not json {'), undefined);
  assert.equal(modelMaxScore(undefined), undefined);
});

test('formatDebugInfo: every section, and "not found" when the page gave no max points', () => {
  const text = formatDebugInfo(grade, {
    note: 'Should be x / 12',
    source: 'panel',
    reportedAt: '2026-12-15T11:00:00.000Z',
    appVersion: '0.2.1',
    context: { pageUrl: 'https://valkolakki.com/x', extensionVersion: '0.2.1' },
  });
  for (const part of [
    '# YO Grader debug info',
    'From: Valkolakki panel',
    'App version: 0.2.1',
    '## Note\nShould be x / 12',
    'Grade id: rev_1',
    'Saved score: 4 / 4',
    'Max points read from the page: not recorded',
    "Max points in the model's reply: 4",
    'DeepSeek · deepseek-v4-pro, 12.3 s',
    '- [passed] 2 / 2: Derivaatta oikein\n  Hyvä.',
    '## Task text\nTehtävä 5 (12 p.)',
    '## HVP\na) 4 p.',
    '## Answer (+ 1 image, not stored)',
    "## Model's raw reply",
  ]) {
    assert.ok(text.includes(part), `missing: ${part}`);
  }
});

test('formatDebugInfo: the page max points when the extension sent them', () => {
  const text = formatDebugInfo({ ...grade, submission: { ...grade.submission!, pageMaxScore: 12 } });
  assert.ok(text.includes('Max points read from the page: 12'));
});

test('formatDebugInfo: an old grade without submission, grader or criteria does not throw', () => {
  const { submission, grader, rawReport, ...old } = grade;
  const text = formatDebugInfo({ ...old, tasks: [{ ...grade.tasks[0], criteriaChecklist: undefined }] });
  assert.ok(text.includes('older than 0.2.1'));
  assert.ok(text.includes('grade made before 0.2.0'));
  assert.ok(text.includes('## Criteria\n(none)'));
});

test('formatDebugInfo: without a grade, only the note and the error', () => {
  const text = formatDebugInfo(undefined, { note: 'Failed', context: { error: 'Timed out' } });
  assert.ok(text.includes('## Note\nFailed'));
  assert.ok(text.includes('## Error shown\nTimed out'));
  assert.ok(text.includes('No saved grade attached'));
  assert.ok(!text.includes('## Points'));
});
