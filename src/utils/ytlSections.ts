import { ExamTask, GradedExam, Subject } from '../types';
import {
  ExamSectionSpec,
  ExamSession,
  getExamStructure,
  getRootProblemNumber,
  taskCount,
  taskRangeText,
} from './examStructure';

export { getRootProblemNumber } from './examStructure';

export interface YtlSectionGroup {
  id: string;
  title: string;
  rangeText: string;
  subtitle: string;
  toolPolicyBadge: string;
  taskQuotaText: string;
  allowedAnswerCount: number;
  totalAvailableTasks: number;
  pointsPerTask: number;
  isAutoGraded?: boolean;
  tasks: ExamTask[];
  attemptedProblemsCount: number;
  earnedScore: number;
  maxScore: number;
  percentage: number;
  surplusNotice?: string;
}

export interface ExamTotals {
  score: number;
  maxScore: number;
  percentage: number;
}

function findSection(sections: ExamSectionSpec[], taskId: string): ExamSectionSpec {
  const n = getRootProblemNumber(taskId);
  return (
    sections.find((s) => n >= s.firstTask && n <= s.lastTask) ??
    // Out-of-range numbers go to the last section if too high, otherwise the first open section.
    (n > sections[sections.length - 1].lastTask
      ? sections[sections.length - 1]
      : sections.find((s) => !s.isAutoGraded) ?? sections[0])
  );
}

/** Maps a task id to the id of its official exam section for the given examination session. */
export function resolveYtlSectionKey(subject: Subject, taskId: string, session?: ExamSession): string {
  return findSection(getExamStructure(subject, session).sections, taskId).id;
}

function quotaText(section: ExamSectionSpec): string {
  const count = taskCount(section);
  const max = section.answerCount * section.pointsPerTask;
  if (section.isAutoGraded) {
    return `Pakollinen monivalinta- ja peruskäsiteosio (${max} p)`;
  }
  if (section.answerCount === count) {
    return `Sisältää ${count} tehtävää, joihin kaikkiin vastataan (${count} × ${section.pointsPerTask} = ${max} p)`;
  }
  return `Sisältää ${count} tehtävää, joista vastataan ${section.answerCount} tehtävään (${section.answerCount} × ${section.pointsPerTask} = ${max} p)`;
}

const sortByTaskNumber = (a: ExamTask, b: ExamTask) => {
  const aN = parseFloat(a.taskId.replace(/[^0-9.]/g, '')) || 0;
  const bN = parseFloat(b.taskId.replace(/[^0-9.]/g, '')) || 0;
  return aN - bN;
};

/**
 * Groups graded tasks into the official sections of the examination and scores each section
 * by the YTL rule: subtasks are summed per main task, each main task is capped at its maximum,
 * and only the best `answerCount` tasks of a section count.
 *
 * The section layout depends on the examination session (long mathematics changed in autumn 2024).
 */
export function groupTasksByYtlSections(
  subject: Subject,
  tasks: ExamTask[],
  autoGradedPoints?: { score: number; maxScore: number },
  session?: ExamSession
): YtlSectionGroup[] {
  const { sections } = getExamStructure(subject, session);
  const bySection = new Map<string, ExamTask[]>(sections.map((s) => [s.id, []]));
  for (const task of tasks) {
    bySection.get(findSection(sections, task.taskId).id)!.push(task);
  }

  return sections.map((section) => {
    const groupTasks = [...bySection.get(section.id)!].sort(sortByTaskNumber);
    const base = {
      id: section.id,
      title: section.title,
      rangeText: taskRangeText(section),
      subtitle: section.subtitle,
      toolPolicyBadge: section.toolPolicyBadge,
      taskQuotaText: quotaText(section),
      allowedAnswerCount: section.answerCount,
      totalAvailableTasks: taskCount(section),
      pointsPerTask: section.pointsPerTask,
    };

    if (section.isAutoGraded) {
      const score = autoGradedPoints?.score ?? groupTasks.reduce((s, t) => s + (t.score || 0), 0);
      const max = autoGradedPoints?.maxScore ?? section.pointsPerTask;
      return {
        ...base,
        isAutoGraded: true,
        tasks: groupTasks,
        attemptedProblemsCount: score > 0 ? 1 : 0,
        earnedScore: score,
        maxScore: max,
        percentage: max > 0 ? Math.round((score / max) * 100) : 0,
      };
    }

    // Sum subtasks (2.1, 2.2 or 1a, 1b) into their main task.
    const problemScores = new Map<number, number>();
    for (const t of groupTasks) {
      const root = getRootProblemNumber(t.taskId);
      problemScores.set(root, (problemScores.get(root) || 0) + (t.score || 0));
    }

    const best = [...problemScores.values()]
      .map((s) => Math.min(section.pointsPerTask, Math.max(0, s)))
      .sort((a, b) => b - a)
      .slice(0, section.answerCount);
    const earned = best.reduce((sum, s) => sum + s, 0);
    const sectionMax = section.answerCount * section.pointsPerTask;
    const attempted = problemScores.size;

    // A whole-task entry stored with the wrong default maximum is shown with the section's maximum.
    const displayTasks = groupTasks.map((t) =>
      !/[.]|\d[a-z]/i.test(t.taskId) && (!t.maxScore || (t.maxScore === 12 && section.pointsPerTask !== 12))
        ? { ...t, maxScore: section.pointsPerTask }
        : t
    );

    return {
      ...base,
      tasks: displayTasks,
      attemptedProblemsCount: attempted,
      earnedScore: earned,
      maxScore: sectionMax,
      percentage: sectionMax > 0 ? Math.round((earned / sectionMax) * 100) : 0,
      surplusNotice:
        attempted > section.answerCount
          ? `Vastattu ${attempted} tehtävään (kiintiö: ${section.answerCount}). YTL-sääntöjen mukaisesti pisteisiin huomioidaan parhaat ${section.answerCount} tehtävää (${section.answerCount} × ${section.pointsPerTask} = ${sectionMax} p).`
          : undefined,
    };
  });
}

/** Exam total computed from the task scores under the official section rules. */
export function computeExamTotals(
  subject: Subject,
  tasks: ExamTask[],
  autoGradedPoints?: { score: number; maxScore: number },
  session?: ExamSession
): ExamTotals {
  const sections = groupTasksByYtlSections(subject, tasks, autoGradedPoints, session);
  const score = sections.reduce((sum, s) => sum + s.earnedScore, 0);
  const maxScore = sections.reduce((sum, s) => sum + s.maxScore, 0);
  return { score, maxScore, percentage: maxScore > 0 ? Math.round((score / maxScore) * 100) : 0 };
}

/** Totals for a stored exam, the single source for every place that shows an exam score. */
export function computeTotalsForExam(exam: GradedExam): ExamTotals {
  return computeExamTotals(
    exam.exam.subject,
    exam.tasks || [],
    exam.autoGradedSection
      ? { score: exam.autoGradedSection.score, maxScore: exam.autoGradedSection.maxScore }
      : undefined,
    { year: exam.exam.year, season: exam.exam.season }
  );
}
