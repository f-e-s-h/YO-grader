import { describe, expect, it } from 'vitest';
import { computeExamTotals, groupTasksByYtlSections, resolveYtlSectionKey } from '../src/utils/ytlSections';
import { describeExamStructure, getExamStructure, maxPointsForTask } from '../src/utils/examStructure';
import { ExamTask } from '../src/types';

const task = (taskId: string, score: number, maxScore = 12): ExamTask => ({
  taskId,
  score,
  maxScore,
  status: 'completed',
  result: score === maxScore ? 'correct' : 'partially_correct',
  errors: [],
  skills: [],
  gradingExplanation: '',
});

const SPRING_2023 = { year: 2023, season: 'spring' as const };
const SPRING_2024 = { year: 2024, season: 'spring' as const };
const AUTUMN_2024 = { year: 2024, season: 'autumn' as const };

describe('long mathematics structure by examination session', () => {
  it('uses A 4/4, B1 5/3, B2 4/3 before autumn 2024', () => {
    for (const session of [SPRING_2023, SPRING_2024]) {
      const s = getExamStructure('math', session).sections;
      expect(s.map((x) => [x.firstTask, x.lastTask, x.answerCount])).toEqual([
        [1, 4, 4],
        [5, 9, 3],
        [10, 13, 3],
      ]);
    }
  });

  it('uses A 6/5, B1 4/3, B2 3/2 from autumn 2024', () => {
    for (const session of [AUTUMN_2024, { year: 2026, season: 'spring' as const }, undefined]) {
      const s = getExamStructure('math', session).sections;
      expect(s.map((x) => [x.firstTask, x.lastTask, x.answerCount])).toEqual([
        [1, 6, 5],
        [7, 10, 3],
        [11, 13, 2],
      ]);
    }
  });

  it('always totals 120 points', () => {
    expect(getExamStructure('math', SPRING_2023).maxScore).toBe(120);
    expect(getExamStructure('math', AUTUMN_2024).maxScore).toBe(120);
    expect(getExamStructure('physics', SPRING_2023).maxScore).toBe(120);
  });

  it('places the same task number in different sections depending on the session', () => {
    expect(resolveYtlSectionKey('math', '5', SPRING_2023)).toBe('math_b1');
    expect(resolveYtlSectionKey('math', '5', AUTUMN_2024)).toBe('math_a');
    expect(resolveYtlSectionKey('math', '10', SPRING_2023)).toBe('math_b2');
    expect(resolveYtlSectionKey('math', '10', AUTUMN_2024)).toBe('math_b1');
  });

  it('describes the structure for prompts without the other session layout', () => {
    const before = describeExamStructure('math', SPRING_2023);
    expect(before).toContain('tasks 1–4 (4 available, all answered)');
    expect(before).toContain('tasks 5–9 (5 available, the candidate answers 3)');
    const after = describeExamStructure('math', AUTUMN_2024);
    expect(after).toContain('tasks 1–6 (6 available, the candidate answers 5)');
  });
});

describe('section scoring', () => {
  it('scores a valid spring 2023 answer set in full (regression: was 92 instead of 102)', () => {
    const tasks = [
      task('1', 12), task('2', 12), task('3', 12), task('4', 12),
      task('5', 10), task('6', 10), task('7', 10),
      task('10', 8), task('11', 8), task('12', 8),
    ];
    const sections = groupTasksByYtlSections('math', tasks, undefined, SPRING_2023);
    expect(sections.map((s) => s.earnedScore)).toEqual([48, 30, 24]);
    expect(sections.some((s) => s.surplusNotice)).toBe(false);
    expect(computeExamTotals('math', tasks, undefined, SPRING_2023)).toEqual({ score: 102, maxScore: 120, percentage: 85 });
  });

  it('counts only the best tasks when more than the quota were answered', () => {
    const tasks = [task('1', 12), task('2', 3), task('3', 12), task('4', 12), task('5', 12), task('6', 12)];
    const [a] = groupTasksByYtlSections('math', tasks, undefined, AUTUMN_2024);
    expect(a.earnedScore).toBe(60);
    expect(a.surplusNotice).toBeTruthy();
  });

  it('sums subtasks into their main task and caps at the task maximum', () => {
    const tasks = [task('2.1', 10, 12), task('2.2', 3, 3), task('3.1', 9, 8), task('3.2', 9, 7)];
    const sections = groupTasksByYtlSections('physics', tasks);
    const osa2 = sections.find((s) => s.id === 'phys_osa2')!;
    expect(osa2.earnedScore).toBe(13 + 15); // 3.x sums to 18 and is capped at 15
    expect(osa2.attemptedProblemsCount).toBe(2);
  });

  it('uses the graded task 1 for physics Part 1 until a score is entered manually', () => {
    const tasks = [task('1', 16, 20), task('2', 15, 15), task('9', 6, 20)];
    expect(computeExamTotals('physics', tasks).score).toBe(37);
    expect(computeExamTotals('physics', tasks, { score: 18, maxScore: 20 }).score).toBe(39);
  });

  it('never returns a negative or over-maximum section score', () => {
    const tasks = [task('7', 40), task('8', -5)];
    const b1 = groupTasksByYtlSections('math', tasks, undefined, AUTUMN_2024)[1];
    expect(b1.earnedScore).toBe(12);
  });

  it('knows the maximum points of a task', () => {
    const physics = getExamStructure('physics');
    expect(maxPointsForTask(physics, '1')).toBe(20);
    expect(maxPointsForTask(physics, '4.2')).toBe(15);
    expect(maxPointsForTask(physics, '10')).toBe(20);
    expect(maxPointsForTask(physics, '14')).toBeUndefined();
  });
});
