import { RevisionCriterionItem, RevisionGradingResult, Subject } from '../types';

export function subjectLabel(subject?: Subject): string {
  if (subject === 'physics') return 'Physics';
  if (subject === 'chemistry') return 'Chemistry';
  return 'Math';
}

/** "valkolakki:fysiikka/kevat-2025" → https://valkolakki.com/yo-kokeet/fysiikka/kevat-2025 (see extension/src/extract.ts). */
export function valkolakkiExamUrl(examKey?: string): string | undefined {
  const match = examKey?.match(/^valkolakki:([a-z0-9-]+)\/([a-z0-9-]+)$/);
  return match ? `https://valkolakki.com/yo-kokeet/${match[1]}/${match[2]}` : undefined;
}

/** Badge colours for a score: green for full points, amber for at least half, red below that. */
export function scoreToneClass(score: number, maxScore: number): string {
  if (score >= maxScore) return 'bg-emerald-100 text-emerald-800';
  if (score >= maxScore * 0.5) return 'bg-amber-100 text-amber-800';
  return 'bg-rose-100 text-rose-800';
}

/** Points with a Finnish decimal comma: 4 → "4", 1.5 → "1,5". Shared with the extension's panel. */
export function formatPoints(points: number): string {
  return Number.isInteger(points) ? String(points) : points.toFixed(1).replace('.', ',');
}

/** A grade's title: "Task 2.1" for a single-task grade (every Valkolakki grade), else its stored label. */
export function gradeTitle(grade: RevisionGradingResult): string {
  const taskId = grade.tasks.length === 1 ? grade.tasks[0].taskId : undefined;
  return taskId ? `Task ${taskId}` : grade.taskLabel || 'Graded answer';
}

/** An HVP criterion's status for its checklist mark; an unknown status counts as missed. */
export function criterionStatus(item: RevisionCriterionItem): RevisionCriterionItem['status'] {
  return item.status === 'passed' || item.status === 'partial' ? item.status : 'missed';
}

export const CRITERION_SYMBOL: Record<RevisionCriterionItem['status'], string> = {
  passed: '✔',
  partial: '½',
  missed: '✘',
};

export interface ExamGroup {
  key: string;
  title: string;
  subject?: Subject;
  url?: string;
  grades: RevisionGradingResult[];
  totalScore: number;
  maxScore: number;
  latest: number;
}

const OTHER_GROUP_KEY = '__other__';

/**
 * Groups grades by Valkolakki exam: newest exam first, tasks in exam order ("2.2" before "2.10").
 * Grades without an exam (older uploads) go into one "Other grades" group at the end.
 */
export function groupByExam(grades: RevisionGradingResult[]): ExamGroup[] {
  const groups = new Map<string, ExamGroup>();
  for (const grade of grades) {
    const key = grade.examKey || OTHER_GROUP_KEY;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        title: key === OTHER_GROUP_KEY ? 'Other grades' : grade.examTitle || key.replace(/^valkolakki:/, ''),
        subject: key === OTHER_GROUP_KEY ? undefined : grade.subject,
        url: valkolakkiExamUrl(grade.examKey),
        grades: [],
        totalScore: 0,
        maxScore: 0,
        latest: 0,
      };
      groups.set(key, group);
    }
    group.grades.push(grade);
    group.totalScore += grade.totalScore;
    group.maxScore += grade.maxScore;
    group.latest = Math.max(group.latest, new Date(grade.createdAt).getTime());
  }

  const taskId = (g: RevisionGradingResult) => g.tasks[0]?.taskId || g.taskLabel || '';
  for (const group of groups.values()) {
    group.grades.sort((a, b) => taskId(a).localeCompare(taskId(b), 'fi', { numeric: true }));
  }
  return [...groups.values()].sort((a, b) => {
    if ((a.key === OTHER_GROUP_KEY) !== (b.key === OTHER_GROUP_KEY)) return a.key === OTHER_GROUP_KEY ? 1 : -1;
    return b.latest - a.latest;
  });
}
