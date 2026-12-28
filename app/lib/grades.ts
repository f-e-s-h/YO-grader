import { ConfidenceLevel, RevisionGradingResult, Subject } from '@contract/types';
import { isCorrected } from '@domain/correction';
import { groupByExam } from '@domain/grades';
import { SUBJECTS } from '@domain/skills';
import type { Messages } from '../i18n/fi';

/** A grade's subject; grades saved without one are math, as in @domain/skillStats. */
export function gradeSubject(grade: RevisionGradingResult): Subject {
  return grade.subject || 'math';
}

/** The grades of one subject, or all of them. */
export function gradesInSubject(grades: RevisionGradingResult[], subject: Subject | 'all'): RevisionGradingResult[] {
  return subject === 'all' ? grades : grades.filter((grade) => gradeSubject(grade) === subject);
}

/**
 * A grade's title in the UI language: "Tehtävä 2.1" / "Task 2.1" for a single-task grade, else its stored label.
 * Same rule as gradeTitle in @domain/grades, which is English only.
 */
export function gradeDisplayTitle(grade: RevisionGradingResult, t: Messages): string {
  const taskId = grade.tasks.length === 1 ? grade.tasks[0].taskId : undefined;
  return taskId ? t.grade.task(taskId) : grade.taskLabel || t.grade.untitled;
}

const LOW: ConfidenceLevel = 'Low';

export interface AnswersFilter {
  subject: Subject | 'all';
  lowConfidenceOnly: boolean;
  query: string;
}

/** An unsure grade that the student hasn't settled by correcting it (T13). */
export const isUnsure = (grade: RevisionGradingResult) => grade.confidence === LOW && !isCorrected(grade);

export const EMPTY_FILTER: AnswersFilter = { subject: 'all', lowConfidenceOnly: false, query: '' };

export function isFilterActive(filter: AnswersFilter): boolean {
  return filter.subject !== 'all' || filter.lowConfidenceOnly || filter.query.trim() !== '';
}

/** U8: the filter as the Answers page's query (`subject=physics&low=1&q=…`); empty when nothing is filtered. */
export function filterToQuery(filter: AnswersFilter): string {
  const params = new URLSearchParams();
  if (filter.subject !== 'all') params.set('subject', filter.subject);
  if (filter.lowConfidenceOnly) params.set('low', '1');
  if (filter.query) params.set('q', filter.query);
  return params.toString();
}

/** U8: the filter a query stands for; anything unknown in it is ignored. */
export function filterFromQuery(query = ''): AnswersFilter {
  const params = new URLSearchParams(query);
  return {
    subject: SUBJECTS.find((subject) => subject === params.get('subject')) ?? 'all',
    lowConfidenceOnly: params.get('low') === '1',
    query: params.get('q') ?? '',
  };
}

/** U8: the graded tasks before and after this one in the same exam, in task order. None for a grade without an exam. */
export function neighbours(
  grades: RevisionGradingResult[],
  grade: RevisionGradingResult
): { previous?: RevisionGradingResult; next?: RevisionGradingResult } {
  if (!grade.examKey) return {};
  const exam = groupByExam(grades.filter((g) => g.examKey === grade.examKey))[0]?.grades ?? [];
  const at = exam.findIndex((g) => g.id === grade.id);
  return at < 0 ? {} : { previous: exam[at - 1], next: exam[at + 1] };
}

/** All the text a search looks at: the title, the exam and the model's feedback. */
function searchText(grade: RevisionGradingResult, title: string): string {
  const parts: (string | undefined)[] = [
    title,
    grade.taskLabel,
    grade.examTitle,
    grade.examKey,
    grade.confidenceNotes,
    grade.correction?.note,
  ];
  for (const task of grade.tasks || []) {
    parts.push(
      task.taskId,
      task.taskTitle,
      task.whatIsCorrect,
      task.pointsLostExplanation,
      task.correctApproach,
      task.alternativePaths
    );
    for (const item of task.criteriaChecklist || []) parts.push(item.criterion, item.feedback);
  }
  return parts
    .filter(Boolean)
    .map((part) => normalize(part as string))
    .join('\n');
}

function normalize(text: string): string {
  return text.toLocaleLowerCase('fi').replace(/\s+/g, ' ').trim();
}

/**
 * Grades that pass the filter. The query is a phrase, matched case-insensitively and with runs of whitespace
 * collapsed, against the grade's title, exam and feedback, so "tehtävä 3" finds task 3 and not every grade
 * that contains a 3.
 */
export function filterGrades(
  grades: RevisionGradingResult[],
  filter: AnswersFilter,
  titleOf: (grade: RevisionGradingResult) => string
): RevisionGradingResult[] {
  const phrase = normalize(filter.query);
  return gradesInSubject(grades, filter.subject).filter((grade) => {
    if (filter.lowConfidenceOnly && !isUnsure(grade)) return false;
    return phrase === '' || searchText(grade, titleOf(grade)).includes(phrase);
  });
}
