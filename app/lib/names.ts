/**
 * How grades, exams and skills are named in the UI language: "Pascalin kolmio", "Fysiikka, syksy 2025,
 * tehtävä 8", "Magnetismi & induktio".
 */
import type { RevisionGradingResult } from '@contract/types';
import { SKILL_LABELS } from '@domain/skills';
import type { Messages } from '../i18n/fi';
import type { Language } from '../i18n/language';
import { gradeDisplayTitle, gradeSubject } from './grades';

/**
 * A skill's name in the UI language. The domain's labels are "English (Finnish)", e.g. "Optics (Optiikka)";
 * an unknown key is shown as it is.
 */
export function skillName(skill: string, language: Language): string {
  const label = SKILL_LABELS[skill];
  if (!label) return skill;
  const match = label.match(/^([^()]+) \(([^()]+)\)$/);
  if (!match) return label;
  return (language === 'fi' ? match[2] : match[1]).trim();
}

/** A grade's own name: the task's title on Valkolakki ("Pascalin kolmio"), else "Tehtävä 12". */
export function gradeName(grade: RevisionGradingResult, t: Messages): string {
  const title = grade.tasks?.length === 1 ? grade.tasks[0].taskTitle?.trim() : undefined;
  return title || gradeDisplayTitle(grade, t);
}

/** The subject, telling long and short math apart when the exam key says which. */
export function subjectName(grade: RevisionGradingResult, t: Messages): string {
  const slug = grade.examKey?.match(/^valkolakki:([a-z0-9-]+)\//)?.[1];
  if (slug === 'matematiikka-pitka') return t.subjects.mathLong;
  if (slug === 'matematiikka-lyhyt') return t.subjects.mathShort;
  return t.subjects[gradeSubject(grade)];
}

/** "syksy 2025" from an exam key such as "valkolakki:fysiikka/syksy-2025"; undefined for any other key. */
export function examPeriod(examKey: string | undefined, t: Messages): string | undefined {
  const match = examKey?.match(/\/(kevat|syksy)-(\d{4})$/);
  if (!match) return undefined;
  return match[1] === 'kevat' ? t.exam.spring(match[2]) : t.exam.autumn(match[2]);
}

/**
 * Where a grade comes from, for the line under its name: "Fysiikka, syksy 2025, tehtävä 8". Without a known
 * exam period the exam's own title stands in ("FI – Kemia, 26.3.2025, tehtävä 4").
 */
export function gradeContext(grade: RevisionGradingResult, t: Messages): string {
  const period = examPeriod(grade.examKey, t);
  const taskId = grade.tasks?.length === 1 ? grade.tasks[0].taskId : undefined;
  const parts = period ? [subjectName(grade, t), period] : [grade.examTitle?.trim() || subjectName(grade, t)];
  if (taskId) parts.push(t.exam.task(taskId));
  return parts.join(', ');
}

/** A short date in the UI language: "21.12." this year, "21.12.2025" for another year. */
export function shortDate(iso: string, t: Messages, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString(t.locale, sameYear ? { day: 'numeric', month: 'numeric' } : undefined);
}
