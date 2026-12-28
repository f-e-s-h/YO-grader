import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RevisionGradingResult } from '@contract/types';
import samples from './__fixtures__/sample-revisions.json' with { type: 'json' };
import { costSummary, formatCost } from './costs';

const sample = samples[0] as unknown as RevisionGradingResult;

test('T16: every grading in the period counts, replaced ones too; an unknown cost is only counted', () => {
  const grader = { provider: 'DeepSeek' as const, model: 'm', durationMs: 1 };
  const grades: RevisionGradingResult[] = [
    {
      ...sample,
      createdAt: '2026-03-10T10:00:00Z',
      grader: { ...grader, usage: { inputTokens: 1, outputTokens: 1, costUsd: 0.02 } },
      attempts: [
        { createdAt: '2026-03-02T10:00:00Z', totalScore: 1, maxScore: 6, costUsd: 0.01 },
        { createdAt: '2026-02-28T10:00:00Z', totalScore: 1, maxScore: 6, costUsd: 5 },
      ],
    },
    { ...sample, createdAt: '2026-03-11T10:00:00Z', grader, attempts: undefined },
    { ...sample, createdAt: 'no date', grader, attempts: undefined },
  ];
  const summary = costSummary(grades, { since: Date.parse('2026-03-01T00:00:00Z') });
  assert.equal(summary.costUsd.toFixed(4), '0.0300');
  assert.deepEqual([summary.count, summary.unknown], [2, 1]);
});

test('T16: small costs are shown in cents', () => {
  const plain = (s: string) => s.replace(/\u00a0/g, ' ');
  assert.equal(plain(formatCost(0.0128, 'fi-FI')), '1,3 ¢');
  assert.equal(formatCost(0.0128, 'en-GB'), '1.3¢');
  assert.equal(formatCost(0.0001, 'en-GB'), '0.1¢', 'never "0.0¢" for something that cost');
  assert.equal(plain(formatCost(0.344, 'fi-FI')), '0,34 $');
  assert.equal(formatCost(0.344, 'en-GB'), '$0.34');
  assert.equal(formatCost(0, 'en-GB'), '$0.00');
});
