/** The contract's runtime values, ERROR_CLASSES (T4) and SERVER_EVENTS (T21), and a type check of the added shapes. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ERROR_CLASSES,
  SERVER_EVENTS,
  type ApiKeysResponse,
  type CorrectionResponse,
  type ErrorClass,
  type ExportFile,
  type HealthResponse,
  type ImportResponse,
  type RegradeResponse,
  type RevisionByTaskResponse,
  type RevisionGradingResult,
  type SkillEvidenceItem,
  type SkillTrend,
  type TaskIndexRequest,
  type TaskIndexResponse,
  type TaskIndexSendResponse,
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

test('0.6.0 shapes: every new field is optional on saved grades', () => {
  const before: RevisionGradingResult = {
    id: 'r1',
    createdAt: '2026-12-01T10:00:00.000Z',
    totalScore: 3,
    maxScore: 12,
    tasks: [],
    confidence: 'High',
    submission: { answerText: 'x = 2', questionText: 'Solve.', hvpText: 'x = 2', imageCount: 0 },
    attempts: [{ createdAt: '2026-11-30T10:00:00.000Z', totalScore: 1, maxScore: 12 }],
    grader: { provider: 'Gemini', model: 'gemini-2.5-flash', durationMs: 900 },
  };
  const after: RevisionGradingResult = {
    ...before,
    submission: { ...before.submission!, mathLevel: 'pitka', language: 'fi' },
    attempts: [{ ...before.attempts![0], answerChanged: false }],
    grader: {
      provider: 'DeepSeek',
      model: 'deepseek-v4-pro',
      durationMs: 1200,
      usage: { inputTokens: 5000, cachedInputTokens: 4000, outputTokens: 900, reasoningTokens: 600, costUsd: 0.002 },
    },
    correction: { totalScore: 5, note: 'The sign was right.', correctedAt: '2026-12-02T10:00:00.000Z' },
    updatedAt: '2026-12-02T10:00:00.000Z',
  };
  const keys: ApiKeysResponse = {
    success: true,
    keys: [{ provider: 'DeepSeek', set: true, result: 'ok', balance: { amount: 4.2, currency: 'USD' } }],
  };
  const corrected: CorrectionResponse = { success: true, revision: after };
  const regrade: RegradeResponse = { success: true, jobId: 'ans_1' };
  const evidence: SkillEvidenceItem = {
    id: 'r1_task_3',
    sourceTitle: 'Matematiikka · Task 3',
    score: 3,
    maxScore: 12,
    percentage: 25,
    date: before.createdAt,
    revisionId: 'r1',
    taskId: '3',
    examTitle: 'Matematiikka',
  };
  assert.ok(keys.success && corrected.success && regrade.success && evidence.revisionId === before.id);
  assert.deepEqual([...SERVER_EVENTS], ['revisions-changed']);
});

test('0.8.0 shapes: a task index entry has no task text, and may have no skill', () => {
  const request: TaskIndexRequest = {
    examKey: 'valkolakki:matematiikka-pitka/kevat-2025',
    subject: 'math',
    mathLevel: 'pitka',
    tasks: [{ taskId: '5', maxScore: 12, text: 'Find the greatest value.' }],
  };
  const { tasks, ...exam } = request;
  const seenAt = '2027-01-02T10:00:00.000Z';
  const saved: TaskIndexResponse = {
    success: true,
    entries: [
      { ...exam, taskId: tasks[0].taskId, maxScore: 12, skills: ['calculus'], seenAt },
      { ...exam, taskId: '1', skills: [], seenAt },
    ],
  };
  // @ts-expect-error T28: the text must never be part of a saved entry.
  const text = saved.entries[0].text;
  const replies: TaskIndexSendResponse[] = [
    { success: true, state: 'labelling' },
    { success: false, error: 'No key' },
  ];
  assert.ok(text === undefined && replies.length === 2);
});
