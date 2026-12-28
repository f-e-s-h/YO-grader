import { useEffect, useState } from 'react';
import type { TaskIndexEntry } from '@contract/types';
import { fetchTaskIndex } from '../lib/taskIndex';

/**
 * T28: the task index; undefined until the first answer, since the day's sheet is chosen once and must not be chosen
 * without it. Read again when the tab gets focus, like the grades: exams are opened in another tab.
 */
export function useTaskIndex(): TaskIndexEntry[] | undefined {
  const [index, setIndex] = useState<TaskIndexEntry[]>();
  useEffect(() => {
    let latest = 0;
    const load = async () => {
      const request = ++latest;
      const entries = await fetchTaskIndex();
      // An empty answer can be a failed one, so it never replaces tasks that are already here.
      if (request === latest) setIndex((prev) => (entries.length === 0 && prev ? prev : entries));
    };
    void load();
    window.addEventListener('focus', load);
    return () => {
      latest = -1;
      window.removeEventListener('focus', load);
    };
  }, []);
  return index;
}
