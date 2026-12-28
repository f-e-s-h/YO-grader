/**
 * T28: tells the YO Grader server once per opened exam which tasks it has, so the daily sheet can suggest one that
 * hasn't been done. Only the open page is read. The server drops the task texts after DeepSeek has labelled them.
 */
import type { TaskIndexRequest } from '@contract/types';
import type { ApiRequest, ApiResponse } from './messages';
import { detectExam, extractTaskIndex } from './extract';

/** How long the number of tasks must stay the same before the exam counts as fully drawn. */
export const SETTLE_MS = 2000;

export interface TaskIndexSender {
  /** After every change of the page; `tasks` is how many HVP blocks it has. */
  pageChanged(tasks: number): void;
  /** Tries again when the first try didn't reach a working server, e.g. YO Grader was started later. */
  retry(): void;
}

export function createTaskIndexSender(api: (request: ApiRequest) => Promise<ApiResponse>): TaskIndexSender {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = '';
  /** The exam that was sent; the exam frame can show another one without a reload. */
  let sentExam: string | undefined;
  let failed = false;

  async function sendIndex() {
    const exam = detectExam(document, location.href);
    // Only an exam with an address can be opened from the sheet.
    if (!exam.subject || !exam.examKey || !/^valkolakki:[a-z0-9-]+\/[a-z0-9-]+$/.test(exam.examKey)) return;
    if (sentExam === exam.examKey) return;
    const tasks = extractTaskIndex(document);
    if (tasks.length === 0) return;
    const { examKey } = exam;
    sentExam = examKey;
    failed = false;
    const body: TaskIndexRequest = {
      examKey,
      examTitle: exam.examTitle,
      subject: exam.subject,
      mathLevel: exam.mathLevel,
      tasks,
    };
    const response = await api({ method: 'POST', path: '/api/task-index', body }).catch(() => null);
    // Silent on purpose: the student didn't ask for this, and grading shows the same problems with their fixes.
    if (!response?.ok && sentExam === examKey) {
      sentExam = undefined;
      failed = true;
    }
  }

  return {
    pageChanged(tasks) {
      const page = `${location.href} ${tasks}`;
      if (page === last) return;
      last = page;
      clearTimeout(timer);
      if (tasks > 0) timer = setTimeout(() => void sendIndex(), SETTLE_MS);
    },
    retry() {
      if (failed) void sendIndex();
    },
  };
}
