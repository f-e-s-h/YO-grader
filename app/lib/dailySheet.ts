import type { RevisionGradingResult, TaskIndexEntry } from '@contract/types';
import { DailySheetItem, dailySheet } from '@domain/dailySheet';
import { dayStart } from '@domain/practiceQueue';

/** The tasks chosen for a day, kept in the browser so a regrade can't reshuffle the day's sheet. */
export const DAILY_SHEET_STORAGE_KEY = 'yo-grader.dailySheet';

type SheetStorage = Pick<Storage, 'getItem' | 'setItem'>;

function savedKeys(day: number, storage?: SheetStorage): string[] | undefined {
  try {
    const saved = JSON.parse((storage ?? window.localStorage).getItem(DAILY_SHEET_STORAGE_KEY) ?? 'null');
    if (saved?.day !== day || !Array.isArray(saved.keys)) return undefined;
    return saved.keys.filter((key: unknown): key is string => typeof key === 'string');
  } catch {
    return undefined;
  }
}

/** Today's sheet: the tasks saved for the day, or newly chosen ones. Works without storage too. */
export function todaysSheet(
  grades: RevisionGradingResult[],
  index: TaskIndexEntry[],
  now: Date,
  storage?: SheetStorage
): DailySheetItem[] {
  return dailySheet(grades, { now, index, keep: savedKeys(dayStart(now.getTime()), storage) });
}

/** Saves the day's tasks. An empty sheet isn't saved, so grades that sync in later can still fill it. */
export function rememberSheet(items: DailySheetItem[], now: Date, storage?: SheetStorage): void {
  if (items.length === 0) return;
  try {
    (storage ?? window.localStorage).setItem(
      DAILY_SHEET_STORAGE_KEY,
      JSON.stringify({ day: dayStart(now.getTime()), keys: items.map((item) => item.key) })
    );
  } catch {
    // Blocked storage: the sheet is chosen again on the next visit.
  }
}
