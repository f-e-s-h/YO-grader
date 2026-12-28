import { Router } from 'express';
import type {
  Subject,
  TaskIndexEntry,
  TaskIndexRequest,
  TaskIndexResponse,
  TaskIndexSendResponse,
  TaskIndexTask,
} from '@contract/types';
import { valkolakkiExamUrl } from '@domain/grades';
import { formatFriendlyErrorMessage, NO_API_KEY_MESSAGE } from '../grading/errors';
import { labelTasks, type TaskLabels } from '../taskIndex/labelTasks';
import type { TaskIndexStore } from '../taskIndex/store';

const SUBJECTS: readonly Subject[] = ['math', 'physics', 'chemistry'];
/** Far above a real exam (about 40 tasks), so a broken page can't run up a bill. */
const MAX_TASKS = 120;
const MAX_TEXT = 20_000;

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** The request with only its known fields, or what is wrong with it. */
export function parseTaskIndexBody(body: any): TaskIndexRequest | string {
  const examKey = text(body?.examKey, 200);
  if (!valkolakkiExamUrl(examKey)) return 'examKey must name a Valkolakki exam.';
  if (!SUBJECTS.includes(body.subject)) return `subject must be one of ${SUBJECTS.join(', ')}.`;
  if (!Array.isArray(body.tasks) || body.tasks.length === 0) return 'tasks must be a list with at least one task.';
  if (body.tasks.length > MAX_TASKS) return `An exam can have at most ${MAX_TASKS} tasks.`;
  const tasks = new Map<string, TaskIndexTask>();
  for (const task of body.tasks) {
    const taskId = text(task?.taskId, 20);
    if (!/^\d+(\.\d+)*$/.test(taskId)) return 'Every task needs a number such as "2.1" as its taskId.';
    const taskText = text(task.text, MAX_TEXT);
    if (!taskText) return `Task ${taskId} has no text.`;
    const { maxScore } = task;
    const hasScore = typeof maxScore === 'number' && Number.isFinite(maxScore) && maxScore > 0;
    if (!tasks.has(taskId)) tasks.set(taskId, { taskId, text: taskText, ...(hasScore ? { maxScore } : {}) });
  }
  const examTitle = text(body.examTitle, 200);
  const level = body.mathLevel === 'pitka' || body.mathLevel === 'lyhyt' ? body.mathLevel : undefined;
  return {
    examKey,
    subject: body.subject,
    ...(examTitle ? { examTitle } : {}),
    ...(body.subject === 'math' && level ? { mathLevel: level } : {}),
    tasks: [...tasks.values()],
  };
}

export interface TaskIndexRouterOptions {
  store: TaskIndexStore;
  env?: NodeJS.ProcessEnv;
  /** `labelTasks` by default; tests pass their own. */
  label?: (subject: Subject, tasks: TaskIndexTask[]) => Promise<TaskLabels>;
}

/**
 * T28: the tasks of the exams opened on Valkolakki, for the daily sheet. The extension posts an exam's tasks each time
 * it is opened; DeepSeek labels the ones not in the index yet, in the background. The task texts are never saved.
 */
export function taskIndexRouter({ store, env = process.env, label = labelTasks }: TaskIndexRouterOptions): Router {
  const router = Router();
  /** The exams being labelled now, so an exam opened in two tabs is paid for once. */
  const running = new Set<string>();

  async function labelAndSave({ tasks, ...exam }: TaskIndexRequest): Promise<void> {
    const labels = await label(exam.subject, tasks);
    const seenAt = new Date().toISOString();
    const entries: TaskIndexEntry[] = [];
    for (const { taskId, maxScore } of tasks) {
      const skills = labels.get(taskId);
      if (skills) entries.push({ ...exam, taskId, ...(maxScore ? { maxScore } : {}), skills, seenAt });
    }
    await store.addEntries(entries);
    console.log(`[taskIndex] ${exam.examKey}: ${entries.length} of ${tasks.length} new tasks labelled.`);
  }

  router.get('/api/task-index', async (req, res) => {
    try {
      const body: TaskIndexResponse = { success: true, entries: await store.getEntries() };
      res.json(body);
    } catch (error: any) {
      console.error('Error reading the task index:', error);
      const body: TaskIndexResponse = { success: false, error: error.message };
      res.status(500).json(body);
    }
  });

  router.post('/api/task-index', async (req, res) => {
    const reply = (status: number, body: TaskIndexSendResponse) => res.status(status).json(body);
    const request = parseTaskIndexBody(req.body);
    if (typeof request === 'string') return reply(400, { success: false, error: request });
    const { examKey } = request;
    if (running.has(examKey)) return reply(202, { success: true, state: 'labelling' });
    running.add(examKey);
    let started = false;
    try {
      const saved = new Set((await store.getEntries()).filter((e) => e.examKey === examKey).map((e) => e.taskId));
      const tasks = request.tasks.filter((task) => !saved.has(task.taskId));
      if (tasks.length === 0) return reply(200, { success: true, state: 'known' });
      if (!env.DEEPSEEK_API_KEY) {
        return reply(503, { success: false, error: formatFriendlyErrorMessage(new Error(NO_API_KEY_MESSAGE)) });
      }
      started = true;
      labelAndSave({ ...request, tasks })
        .catch((error) =>
          console.warn(`[taskIndex] ${examKey}: not labelled, trying again when it is opened next.`, error?.message)
        )
        .finally(() => running.delete(examKey));
      return reply(202, { success: true, state: 'labelling' });
    } catch (error: any) {
      console.error('Error reading the task index:', error);
      return reply(500, { success: false, error: error.message });
    } finally {
      if (!started) running.delete(examKey);
    }
  });

  return router;
}
