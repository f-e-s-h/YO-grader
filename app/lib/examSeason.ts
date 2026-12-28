import { ExamSeason, nextSeason } from '@domain/examBoundaries';

/** T20: which exams the projection is for, kept in the browser once chosen. */
export const EXAM_SEASON_STORAGE_KEY = 'yo-grader.examSeason';

type SeasonStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** The season chosen earlier, else the next exams by date. */
export function savedSeason(now: Date, storage?: SeasonStorage): ExamSeason {
  try {
    const saved = (storage ?? window.localStorage).getItem(EXAM_SEASON_STORAGE_KEY);
    if (saved === 'spring' || saved === 'fall') return saved;
  } catch {
    // Blocked storage: the date decides.
  }
  return nextSeason(now);
}

export function saveSeason(season: ExamSeason, storage?: SeasonStorage): void {
  try {
    (storage ?? window.localStorage).setItem(EXAM_SEASON_STORAGE_KEY, season);
  } catch {
    // Blocked storage: the choice lasts until the page is reloaded.
  }
}
