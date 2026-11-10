import { describe, expect, it } from 'vitest';
import { isFatalProviderError, parseGradingMarkdown, robustJsonParse } from '../server/geminiService';

const parse = (md: string, subject: 'math' | 'physics' = 'math') => parseGradingMarkdown(md, subject, 2025, 'spring');

describe('parseGradingMarkdown (legacy Gemini report format)', () => {
  it('reads a plain task block', () => {
    const r = parse('## Task 3\n\nSkill: calculus\n\nScore: 9 / 12\n\nConfidence: High\n\n### Why\n- sign error\n');
    expect(r.tasks).toHaveLength(1);
    expect(r.tasks[0]).toMatchObject({ taskId: '3', score: 9, maxScore: 12, result: 'partially_correct' });
    expect(r.tasks[0].skills[0].skill).toBe('calculus');
  });

  it('reads a score whose label is bold (regression: was read as 0)', () => {
    const r = parse('## Task 3\n\n**Score:** 9 / 12\n');
    expect(r.tasks[0].score).toBe(9);
    expect(r.lowConfidence).toBe(false);
  });

  it('accepts Finnish task headings (regression: task was dropped)', () => {
    const r = parse('## Tehtävä 3\n\nScore: 9 / 12\n');
    expect(r.tasks.map((t) => t.taskId)).toEqual(['3']);
  });

  it('does not mark a scored task as not attempted because of one phrase', () => {
    const r = parse('## Task 5\n\nScore: 8 / 12\n\n### Points lost\n- Student did not answer part c.\n');
    expect(r.tasks[0].status).toBe('completed');
    expect(r.tasks[0].result).toBe('partially_correct');
  });

  it('marks a zero-point unanswered task as not attempted', () => {
    const r = parse('## Task 5\n\nScore: 0 / 12\n\nTask not attempted.\n');
    expect(r.tasks[0].status).toBe('not_attempted');
  });

  it('clamps a score above the maximum', () => {
    expect(parse('## Task 1\n\nScore: 14 / 12\n').tasks[0].score).toBe(12);
  });

  it('flags a task whose score cannot be read instead of silently giving 0', () => {
    const r = parse('## Task 1\n\nScore: 12 / 12\n\n## Task 2\n\nSkill: calculus\n\nSco');
    expect(r.tasks[1].score).toBe(0);
    expect(r.lowConfidence).toBe(true);
    expect(r.lowConfidenceReason).toContain('task 2');
  });

  it('computes the total from the tasks and ignores a contradicting total in the report', () => {
    const r = parse('## Task 1\n\nScore: 12 / 12\n\n## Task 2\n\nScore: 6 / 12\n\n## TOTAL SCORE\n30 / 120\n');
    expect(r.exam).toMatchObject({ score: 18, maxScore: 120, percentage: 15 });
  });

  it('takes deductions only from the ERROR LOG table', () => {
    const md =
      '## Task 2\n\nScore: 10 / 12\n\n| x | f(x) | note | 3 | ok |\n\n' +
      '## ERROR LOG\n\n| Task | Error | Category | Points lost | Recurring |\n|---|---|---|---|---|\n| 2 | Sign error | Algebraic error | 2 | No |\n';
    const r = parse(md);
    expect(r.tasks[0].errors).toEqual([{ description: 'Sign error', category: 'algebraic_error', pointsLost: 2 }]);
  });

  it('uses the physics default maximum when the task number implies it', () => {
    const r = parse('## Task 9\n\nScore: 6 / 20\n', 'physics');
    expect(r.tasks[0].maxScore).toBe(20);
  });
});

describe('robustJsonParse', () => {
  it('parses fenced JSON', () => {
    expect(robustJsonParse('```json\n{"a": 1}\n```')).toEqual({ a: 1 });
  });
  it('extracts JSON surrounded by prose', () => {
    expect(robustJsonParse('Here you go: {"a": [1, 2,]} thanks')).toEqual({ a: [1, 2] });
  });
  it('throws on text without JSON', () => {
    expect(() => robustJsonParse('no json here')).toThrow();
  });
});

describe('isFatalProviderError', () => {
  it('treats authentication problems as fatal', () => {
    expect(isFatalProviderError({ status: 401 })).toBe(true);
    expect(isFatalProviderError(new Error('API key not valid. Please pass a valid API key.'))).toBe(true);
  });
  it('lets availability problems cascade', () => {
    expect(isFatalProviderError({ status: 503, message: 'UNAVAILABLE' })).toBe(false);
    expect(isFatalProviderError({ status: 404, message: 'model not found' })).toBe(false);
  });
});
