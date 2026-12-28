import type { Subject, TaskIndexTask } from '@contract/types';
import { SKILLS_BY_SUBJECT } from '@domain/skills';
import { buildTaskSkillsUserPrompt, getTaskSkillsSystemPrompt } from '../../prompts/loader';
import { robustJsonParse } from '../grading/modelJson';
import { callWithRetry } from '../grading/retry';
import type { ModelRequest } from '../grading/types';
import { callDeepSeek, deepSeekLightModel } from '../providers/deepseek';

const LABEL_DEADLINE_MS = 90_000;

export type CallModel = (request: ModelRequest, signal: AbortSignal) => Promise<string>;

/**
 * Flash without its reasoning step (`quick`): 95–98 % of 55 hand-labelled tasks right in three rounds, in 3 s.
 * Reasoning was no better and took minutes for a physics exam.
 */
const askLightModel: CallModel = (request, signal) => callDeepSeek(deepSeekLightModel(), request, signal);

/** The skills by task number: one skill, or none when no single skill fits. A task the model left out is missing. */
export type TaskLabels = Map<string, string[]>;

/**
 * T28: asks DeepSeek which skill each task of one exam mainly tests, in one request. The word-based
 * `inferSkillFromText` isn't used: it was right for only 73 % of the same tasks. A skill outside the subject's list
 * counts as none, so a wrong name can never suggest a task.
 */
export async function labelTasks(
  subject: Subject,
  tasks: TaskIndexTask[],
  call: CallModel = askLightModel
): Promise<TaskLabels> {
  const deadline = Date.now() + LABEL_DEADLINE_MS;
  const request: ModelRequest = {
    systemInstruction: getTaskSkillsSystemPrompt(subject),
    userPrompt: buildTaskSkillsUserPrompt(tasks),
    images: [],
    quick: true,
  };
  const reply = await callWithRetry(
    () => call(request, AbortSignal.timeout(Math.max(1, deadline - Date.now()))),
    2,
    2500,
    'labelTasks',
    { deadline }
  );
  const parsed = robustJsonParse<Record<string, unknown>>(reply);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('The labels were not JSON.');
  const known: readonly string[] = SKILLS_BY_SUBJECT[subject];
  const labels: TaskLabels = new Map();
  for (const { taskId } of tasks) {
    if (!Object.hasOwn(parsed, taskId)) continue;
    const skill = parsed[taskId];
    labels.set(taskId, typeof skill === 'string' && known.includes(skill) ? [skill] : []);
  }
  return labels;
}
