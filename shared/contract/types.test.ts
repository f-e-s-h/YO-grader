/** The contract's only runtime value, ERROR_CLASSES (T4), and a type check of the 0.2.0 shapes. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ERROR_CLASSES,
  type ErrorClass,
  type ExportFile,
  type HealthResponse,
  type ImportResponse,
  type RevisionByTaskResponse,
  type RevisionGradingResult,
  type SkillTrend,
} from './types';

test('ERROR_CLASSES: the prompt list of Round 1, plus reasoning_error and other, without duplicates', () => {
  assert.deepEqual(
    [...ERROR_CLASSES],
    [
      'None',
      'calculation_error',
      'conceptual_error',
      'notation_error',
      'missing_justification',
      'incomplete',
      'precision_error',
      'units_error',
      'reasoning_error',
      'other',
    ]
  );
  assert.equal(new Set(ERROR_CLASSES).size, ERROR_CLASSES.length);
});

test('0.2.0 shapes: a grade from before Round 2 is still a valid RevisionGradingResult', () => {
  const old: RevisionGradingResult = {
    id: 'r1',
    createdAt: '2026-01-01T10:00:00.000Z',
    totalScore: 3,
    maxScore: 4,
    tasks: [],
    confidence: 'High',
  };
  const grade: RevisionGradingResult = {
    ...old,
    submission: { answerText: 'x = 2', questionText: 'Solve.', hvpText: 'x = 2', imageCount: 0 },
    attempts: [{ createdAt: '2025-12-31T10:00:00.000Z', totalScore: 1, maxScore: 4 }],
    grader: { provider: 'DeepSeek', model: 'deepseek-v4-pro', durationMs: 1200 },
  };
  const error: ErrorClass = 'other';
  const byTask: RevisionByTaskResponse[] = [
    { success: true, revision: grade },
    { success: false, error: 'No grade for this task' },
  ];
  const file: ExportFile = { version: 1, exportedAt: '2026-01-02T00:00:00.000Z', revisions: [old, grade] };
  const imported: ImportResponse = { success: true, added: 1, replaced: 0, kept: 1 };
  const health: HealthResponse = { status: 'ok', version: '0.2.0', providers: { deepseek: true, gemini: false } };
  const trend: SkillTrend = {
    skill: 'calculus',
    subject: 'math',
    points: [{ date: old.createdAt, percentage: 75, rollingAverage: 75, revisionId: old.id }],
    direction: 'insufficient_data',
    change: 0,
  };
  assert.ok(error && byTask.length && file.revisions.length && imported.success && health.providers && trend.points);
});
