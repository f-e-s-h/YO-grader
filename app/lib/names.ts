/**
 * How grades and exams are named in the UI language: "Pascalin kolmio", "Fysiikka, syksy 2025, tehtävä 8".
 * Skills are named by skillLabel in @domain/skills.
 */
import type { RevisionGradingResult, SkillEvidenceItem, Subject } from '@contract/types';
import type { Messages } from '../i18n/fi';
import { gradeDisplayTitle, gradeSubject } from './grades';

/** A grade's own name: the task's title on Valkolakki ("Pascalin kolmio"), else "Tehtävä 12". */
export function gradeName(grade: RevisionGradingResult, t: Messages): string {
  const title = grade.tasks?.length === 1 ? grade.tasks[0].taskTitle?.trim() : undefined;
  return title || gradeDisplayTitle(grade, t);
}

/** A task of an exam, graded or not (T28). */
export interface TaskPlace {
  subject: Subject;
  examKey?: string;
  examTitle?: string;
  taskId?: string;
}

function placeSubjectName({ subject, examKey }: TaskPlace, t: Messages): string {
  const slug = examKey?.match(/^valkolakki:([a-z0-9-]+)\//)?.[1];
  if (slug === 'matematiikka-pitka') return t.subjects.mathLong;
  if (slug === 'matematiikka-lyhyt') return t.subjects.mathShort;
  return t.subjects[subject];
}

/** The subject, telling long and short math apart when the exam key says which. */
export function subjectName(grade: RevisionGradingResult, t: Messages): string {
  return placeSubjectName({ subject: gradeSubject(grade), examKey: grade.examKey }, t);
}

/** "syksy 2025" from an exam key such as "valkolakki:fysiikka/syksy-2025"; undefined for any other key. */
export function examPeriod(examKey: string | undefined, t: Messages): string | undefined {
  const match = examKey?.match(/\/(kevat|syksy)-(\d{4})$/);
  if (!match) return undefined;
  return match[1] === 'kevat' ? t.exam.spring(match[2]) : t.exam.autumn(match[2]);
}

/**
 * Where a task comes from: "Fysiikka, syksy 2025, tehtävä 8". Without a known exam period the exam's own title stands
 * in ("FI – Kemia, 26.3.2025, tehtävä 4").
 */
export function taskContext(place: TaskPlace, t: Messages): string {
  const period = examPeriod(place.examKey, t);
  const subject = placeSubjectName(place, t);
  const parts = period ? [subject, period] : [place.examTitle?.trim() || subject];
  if (place.taskId) parts.push(t.exam.task(place.taskId));
  return parts.join(', ');
}

/** Where a grade comes from, for the line under its name. */
export function gradeContext(grade: RevisionGradingResult, t: Messages): string {
  const taskId = grade.tasks?.length === 1 ? grade.tasks[0].taskId : undefined;
  return taskContext({ subject: gradeSubject(grade), examKey: grade.examKey, examTitle: grade.examTitle, taskId }, t);
}

/**
 * T14: a task on the Skills page: "Pascalin kolmio (Fysiikka, syksy 2025, tehtävä 8)", or only the place when the task
 * has no title of its own.
 */
export function evidenceTitle(
  item: SkillEvidenceItem,
  subject: Subject,
  grades: RevisionGradingResult[],
  t: Messages
): string {
  const grade = grades.find((g) => g.id === item.revisionId);
  const place = taskContext({ subject, examKey: grade?.examKey, examTitle: item.examTitle, taskId: item.taskId }, t);
  const title = grade?.tasks.find((task) => task.taskId === item.taskId)?.taskTitle?.trim();
  return title ? `${title} (${place})` : place;
}

/** A short date in the UI language: "21.12." this year, "21.12.2025" for another year. */
export function shortDate(iso: string, t: Messages, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString(t.locale, sameYear ? { day: 'numeric', month: 'numeric' } : undefined);
}
