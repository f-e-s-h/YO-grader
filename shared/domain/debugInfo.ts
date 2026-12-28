import type { BugReportContext, BugReportSource, RevisionGradingResult } from '@contract/types';
import { effectiveScore, isCorrected } from './correction';
import { formatPoints } from './grades';

/** What the caller knows besides the grade: the report's note and where it came from. All optional. */
export interface DebugInfoExtra {
  /** The student's own words about what went wrong. */
  note?: string;
  source?: BugReportSource;
  /** When the report was made (ISO 8601). Pure: the caller passes the clock. */
  reportedAt?: string;
  /** The YO Grader version (`package.json` version). */
  appVersion?: string;
  context?: BugReportContext;
}

/**
 * The max points in the model's own JSON reply (`rawReport`), which may be wrapped in a ```json fence or have
 * text around it: the sum over its `tasks` (a task graded as subtasks 5.1 and 5.2 has one entry each), else the
 * reply's own `maxScore`. Undefined when the reply has none or doesn't parse.
 */
export function modelMaxScore(rawReport?: string): number | undefined {
  if (!rawReport) return undefined;
  const start = rawReport.indexOf('{');
  const end = rawReport.lastIndexOf('}');
  if (start === -1 || end <= start) return undefined;
  let parsed: any;
  try {
    parsed = JSON.parse(rawReport.slice(start, end + 1));
  } catch {
    return undefined;
  }
  const toN = (raw: unknown) =>
    typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw.replace(',', '.')) : NaN;
  const tasks: unknown[] = Array.isArray(parsed?.tasks) ? parsed.tasks : [];
  const taskMaxes = tasks.map((t: any) => toN(t?.maxScore));
  if (taskMaxes.length > 0 && taskMaxes.every(Number.isFinite)) {
    return Math.round(taskMaxes.reduce((sum, n) => sum + n, 0) * 1000) / 1000;
  }
  const n = toN(parsed?.maxScore);
  return Number.isFinite(n) ? n : undefined;
}

const line = (label: string, value: unknown) =>
  value === undefined || value === null || value === '' ? undefined : `${label}: ${value}`;

function section(title: string, body: string | undefined): string[] {
  return [`## ${title}`, body?.trim() ? body.trim() : '(none)', ''];
}

/**
 * Everything needed to debug one grade, as plain text with Markdown-style headings (readable in Notepad and pasted
 * into a chat): the report's note and context, the points (saved, read from the page, and in the model's own reply),
 * the grader, the criteria, then the task, HVP, answer and the model's raw reply. Without a grade (grading failed)
 * only the note and context. Never includes API keys: a grade holds none.
 */
export function formatDebugInfo(grade?: RevisionGradingResult, extra: DebugInfoExtra = {}): string {
  const ctx = extra.context ?? {};
  const out: string[] = ['# YO Grader debug info', ''];

  const head = [
    line('Reported', extra.reportedAt),
    line('From', extra.source === 'panel' ? 'Valkolakki panel' : extra.source === 'app' ? 'YO Grader app' : undefined),
    line('App version', extra.appVersion),
    line('Extension version', ctx.extensionVersion),
    line('UI language', ctx.uiLanguage),
    line('Page', ctx.pageUrl),
  ].filter(Boolean) as string[];
  if (head.length) out.push(...head, '');

  if (extra.note !== undefined) out.push(...section('Note', extra.note));
  if (ctx.error) out.push(...section('Error shown', ctx.error));

  if (!grade) {
    out.push('(No saved grade attached.)', '');
    return out.join('\n').trimEnd() + '\n';
  }

  const task = grade.tasks?.[0];
  const sub = grade.submission;
  const fromModel = modelMaxScore(grade.rawReport);
  out.push(
    '## Grade',
    ...([
      line('Grade id', grade.id),
      line('Graded', grade.createdAt),
      line('Exam', grade.examTitle),
      line('Exam key', grade.examKey),
      line('Task', task?.taskId ?? grade.taskLabel),
      line('Task title', task?.taskTitle),
      line('Subject', grade.subject),
      line('HVP version', grade.hvpVersion ?? sub?.hvpVersion),
      line('Source', grade.source),
    ].filter(Boolean) as string[]),
    ''
  );

  out.push(
    '## Points',
    `Saved score: ${formatPoints(grade.totalScore)} / ${formatPoints(grade.maxScore)}`,
    ...(isCorrected(grade)
      ? [
          `Corrected by the student to: ${formatPoints(effectiveScore(grade))}` +
            (grade.correction!.note ? ` (${grade.correction!.note})` : ''),
        ]
      : []),
    `Max points read from the page: ${
      sub?.pageMaxScore !== undefined
        ? formatPoints(sub.pageMaxScore)
        : 'not recorded (the page sent none, so the model took the maximum from the HVP; or the grade is older than 0.2.1)'
    }`,
    `Max points in the model's reply: ${fromModel !== undefined ? formatPoints(fromModel) : 'not found'}`,
    `Confidence: ${grade.confidence}${grade.confidenceNotes ? ` (${grade.confidenceNotes})` : ''}`,
    ''
  );

  if (grade.grader) {
    const seconds = grade.grader.durationMs > 0 ? `, ${(grade.grader.durationMs / 1000).toFixed(1)} s` : '';
    out.push('## Grader', `${grade.grader.provider} · ${grade.grader.model}${seconds}`, '');
  }
  if (grade.attempts?.length) {
    out.push(
      '## Earlier attempts',
      ...grade.attempts.map((a) => `${a.createdAt}: ${formatPoints(a.totalScore)} / ${formatPoints(a.maxScore)}`),
      ''
    );
  }

  const criteria = task?.criteriaChecklist ?? [];
  out.push(
    ...section(
      'Criteria',
      criteria
        .map(
          (c) =>
            `- [${c.status}] ${formatPoints(c.pointsEarned)} / ${formatPoints(c.pointsAllocated)}: ${c.criterion}` +
            (c.feedback ? `\n  ${c.feedback}` : '')
        )
        .join('\n')
    )
  );
  if (task) {
    out.push(
      ...section(
        'Feedback',
        [
          line('Correct', task.whatIsCorrect),
          line('Points lost', task.pointsLostExplanation),
          line('Error type', task.errorClassification),
        ]
          .filter(Boolean)
          .join('\n')
      )
    );
  }

  if (sub) {
    out.push(...section('Task text', sub.questionText));
    out.push(...section('HVP', sub.hvpText));
    out.push(
      ...section(
        `Answer${sub.imageCount ? ` (+ ${sub.imageCount} image${sub.imageCount === 1 ? '' : 's'}, not stored)` : ''}`,
        sub.answerText
      )
    );
  } else {
    out.push('(No task text, HVP or answer stored: grade made before 0.2.0.)', '');
  }
  out.push(...section("Model's raw reply", grade.rawReport));

  return out.join('\n').trimEnd() + '\n';
}
