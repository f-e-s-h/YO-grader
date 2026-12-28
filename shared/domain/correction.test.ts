/** T13: which score counts after a correction, everywhere a score is read. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GradeCorrection, RevisionGradingResult } from '@contract/types';
import { attemptHistory } from './attempts';
import { effectiveGrade, effectiveScore, isCorrected } from './correction';
import { dailySheet } from './dailySheet';
import { formatDebugInfo } from './debugInfo';
import { groupByExam } from './grades';
import { gradePointBlocks } from './pointBlocks';
import { masteredTasks, newestGrades, practiceQueue } from './practiceQueue';
import { progressSeries } from './progress';
import { computeSkillStatistics } from './skillStats';

function grade(totalScore: number, corrected?: number): RevisionGradingResult {
  const correction: GradeCorrection | undefined =
    corrected === undefined
      ? undefined
      : { totalScore: corrected, note: 'Sievennys oli oikein', correctedAt: '2026-03-02T10:00:00Z' };
  return {
    id: 'g1',
    createdAt: '2026-03-01T10:00:00Z',
    subject: 'physics',
    source: 'valkolakki',
    examKey: 'valkolakki:fysiikka/syksy-2025',
    totalScore,
    maxScore: 6,
    confidence: 'Low',
    ...(correction ? { correction } : {}),
    tasks: [
      {
        taskId: '4',
        score: totalScore,
        maxScore: 6,
        status: 'completed',
        skills: [{ skill: 'optics', performance: 'weak' }],
        errorClassification: 'units_error',
        whatIsCorrect: '',
        correctApproach: '',
      },
    ],
  };
}

test("the corrected score counts, kept between 0 and the maximum; without one the model's score does", () => {
  assert.equal(effectiveScore(grade(2)), 2);
  assert.equal(effectiveScore(grade(2, 0)), 0);
  assert.equal(effectiveScore(grade(2, 4.5)), 4.5);
  assert.equal(effectiveScore(grade(2, 60)), 6);
  assert.equal(effectiveScore(grade(2, -1)), 0);
  assert.equal(isCorrected(grade(2, NaN)), false);
  const plain = grade(2);
  assert.equal(effectiveGrade(plain), plain);
  const once = effectiveGrade(grade(2, 6));
  assert.equal(effectiveGrade(once), once, 'applying it twice changes nothing');
  assert.equal(once.tasks[0].errorClassification, 'None');
  assert.equal(effectiveGrade(grade(2, 5)).tasks[0].errorClassification, 'units_error');
});

test('every list and statistic counts the corrected score', () => {
  const wrong = [grade(1)];
  const right = [grade(1, 6)];
  const skill = (g: RevisionGradingResult[]) => computeSkillStatistics(g).find((s) => s.skill === 'optics')!;
  assert.equal(skill(wrong).averagePerformance, 17);
  assert.equal(skill(right).averagePerformance, 100, "the model's own 'weak' tag no longer caps it");
  assert.equal(skill(right).recentEvidences[0].score, 6);
  assert.equal(progressSeries(right)[0].percentage, 100);
  assert.deepEqual(
    practiceQueue(wrong).map((i) => i.kind),
    ['check']
  );
  assert.deepEqual(practiceQueue(right), []);
  assert.deepEqual(
    practiceQueue([grade(1, 2)]).map((i) => i.kind),
    ['retry'],
    'the student has checked the score, so it is a task to do again'
  );
  assert.equal(masteredTasks(right).length, 1);
  assert.equal(newestGrades(right)[0].totalScore, 6);
  assert.equal(groupByExam(right)[0].totalScore, 6);
  assert.equal(gradePointBlocks(right[0])!.earned, 6);
  assert.equal(attemptHistory(right[0])[0].totalScore, 6);
  assert.match(
    formatDebugInfo(right[0]),
    /Saved score: 1 \/ 6\nCorrected by the student to: 6 \(Sievennys oli oikein\)/
  );
});

test("today's sheet doesn't put today's correction on the attempt before it", () => {
  const now = new Date(2026, 2, 30, 12);
  const g: RevisionGradingResult = {
    ...grade(1, 6),
    confidence: 'High' as const,
    createdAt: new Date(2026, 2, 30, 9).toISOString(),
  };
  g.attempts = [{ createdAt: new Date(2026, 2, 1, 9).toISOString(), totalScore: 2, maxScore: 6 }];
  const [item] = dailySheet([g], { now });
  assert.equal(item?.done, true, 'on the sheet because it went badly last time, and done today');
  assert.equal(item.grade?.totalScore, 6);
});
