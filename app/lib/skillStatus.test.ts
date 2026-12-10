import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SkillStat } from '@contract/types';
import { isMastered, needsWork, skillStatus } from './skillStatus';

function row(observations: number, averagePerformance: number, statusType: SkillStat['statusType']): SkillStat {
  return {
    skill: 'algebra',
    subject: 'math',
    observations,
    averagePerformance,
    statusType,
    confidence: 'Low',
    recentEvidences: [],
  };
}

test('skillStatus is taken from statusType, not recomputed from the numbers', () => {
  assert.equal(skillStatus(row(0, 0, 'insufficient_evidence')), 'no_data');
  // Two tasks under 65 % used to count as a "priority" while the row said "insufficient evidence" (S3).
  assert.equal(skillStatus(row(2, 30, 'insufficient_evidence')), 'insufficient');
  assert.equal(needsWork(row(2, 30, 'insufficient_evidence')), false);
  assert.equal(skillStatus(row(3, 40, 'weak_performance')), 'weak');
  assert.equal(needsWork(row(3, 40, 'weak_performance')), true);
});

test('mastered needs solid_performance and at least 70 %', () => {
  assert.equal(isMastered(row(4, 70, 'solid_performance')), true);
  assert.equal(skillStatus(row(4, 67, 'solid_performance')), 'fair');
  assert.equal(isMastered(row(4, 67, 'solid_performance')), false);
  assert.equal(isMastered(row(2, 100, 'insufficient_evidence')), false);
});
