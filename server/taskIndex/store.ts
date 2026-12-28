import fs from 'fs';
import path from 'path';
import type { TaskIndexEntry } from '@contract/types';

/** T28: the tasks of opened exams. Not in sync or backups: opening an exam rebuilds it. */
export const TASK_INDEX_FILE = path.join(process.cwd(), 'data', 'task-index.json');

export interface TaskIndexStore {
  getEntries(): Promise<TaskIndexEntry[]>;
  /** Adds the entries whose `examKey` + `taskId` aren't saved yet; a saved entry stays as it is. */
  addEntries(entries: TaskIndexEntry[]): Promise<void>;
}

const keyOf = (entry: Pick<TaskIndexEntry, 'examKey' | 'taskId'>) => `${entry.examKey}#${entry.taskId}`;

function isEntry(value: any): value is TaskIndexEntry {
  return (
    typeof value?.examKey === 'string' &&
    typeof value.taskId === 'string' &&
    typeof value.subject === 'string' &&
    Array.isArray(value.skills)
  );
}

/** The index in one JSON file, written atomically and one write at a time. */
export function createTaskIndexStore(file: string): TaskIndexStore {
  let queue: Promise<unknown> = Promise.resolve();

  async function getEntries(): Promise<TaskIndexEntry[]> {
    let content: string;
    try {
      content = await fs.promises.readFile(file, 'utf8');
    } catch (error: any) {
      if (error?.code === 'ENOENT') return [];
      throw error;
    }
    try {
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) return parsed.filter(isEntry);
    } catch {
      // Handled below.
    }
    // Unlike the grades, nothing is lost by starting over: each exam is labelled again when it is opened.
    console.warn(`${path.basename(file)} is unreadable, so the list of opened exams' tasks starts over.`);
    return [];
  }

  async function add(entries: TaskIndexEntry[]): Promise<void> {
    const saved = await getEntries();
    const keys = new Set(saved.map(keyOf));
    const added = entries.filter((entry) => !keys.has(keyOf(entry)) && keys.add(keyOf(entry)));
    if (added.length === 0) return;
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    try {
      await fs.promises.writeFile(temp, JSON.stringify([...saved, ...added], null, 2), 'utf8');
      await fs.promises.rename(temp, file);
    } catch (error) {
      await fs.promises.rm(temp, { force: true }).catch(() => {});
      throw error;
    }
  }

  return {
    getEntries,
    addEntries(entries) {
      const result = queue.then(() => add(entries));
      queue = result.catch(() => {});
      return result;
    },
  };
}
