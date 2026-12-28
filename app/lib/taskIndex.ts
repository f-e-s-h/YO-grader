import type { TaskIndexEntry, TaskIndexResponse } from '@contract/types';

/** T28: the tasks of the exams opened on Valkolakki. Empty when they can't be read: the sheet works without them. */
export async function fetchTaskIndex(request: typeof fetch = fetch): Promise<TaskIndexEntry[]> {
  try {
    const response = await request('/api/task-index');
    const data = (await response.json()) as TaskIndexResponse;
    return data?.success && Array.isArray(data.entries) ? data.entries : [];
  } catch {
    return [];
  }
}
