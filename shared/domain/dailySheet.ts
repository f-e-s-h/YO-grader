/**
 * S13: today's sheet, a short set of real YO tasks to do again today (the app's "Tänään" card). Chosen by code from
 * the saved grades, not by a model:
 *
 * - The budget is in points: a YO exam gives about 3 minutes per point (6 h for 120 p), so 15 points is about 45 min.
 * - A skill comes due by its score on the newest task that has it (`SKILL_DUE_DAYS`); the weakest due skill goes first.
 * - A task comes back only when it has rested (`retryDueAt`), and one that went well (90 % or more) after 21 days.
 *   A low-confidence grade never does: its points may be wrong, so the practice queue asks to check it instead.
 * - No two tasks in a row train the same skill, and subjects alternate when more than one has something due.
 * - Grades made today don't change the choice, they only mark their task done.
 */
import type { RevisionGradingResult, Subject } from '@contract/types';
import { attemptHistory, latestGradePerTask, valkolakkiTaskKey } from './attempts';
import { valkolakkiExamUrl } from './grades';
import { PRACTICE_RULE, dayStart, retryDueAt } from './practiceQueue';
import { skillScoreForTask } from './skillStats';

export const DAILY_SHEET_POINTS = 15;
export const MINUTES_PER_POINT = 3;

/** Days until a skill is due again, by its score on the newest task: under 50, 50–80, over 80 %. */
export const SKILL_DUE_DAYS = { weak: 3, middling: 7, strong: 21 } as const;

export interface DailySheetItem {
  /** The task: `valkolakkiTaskKey`, e.g. "valkolakki:fysiikka/syksy-2025#8". Stable when it is graded again. */
  key: string;
  subject: Subject;
  /** The task's newest grade: today's when `done`, else the earlier one. */
  grade: RevisionGradingResult;
  /** The task's exam on Valkolakki. */
  url: string;
  /** The most points the task gives. */
  points: number;
  /** The skill it was chosen for. Show it only once the task is done: finding the method is part of the exercise. */
  skill?: string;
  /** True when the task was graded today. */
  done: boolean;
}

export interface DailySheetOptions {
  now: Date;
  budgetPoints?: number;
  /**
   * The keys chosen earlier today. Those tasks stay, in that order. A regrade replaces the old grade and its skills, so
   * choosing again after it could give a different sheet.
   */
  keep?: string[];
}

/** A grade as it was before today: a task graded again today goes back to its last earlier attempt. */
function beforeToday(grade: RevisionGradingResult, today: number): RevisionGradingResult | undefined {
  const ms = Date.parse(grade.createdAt);
  if (!Number.isFinite(ms) || ms < today) return grade;
  const earlier = attemptHistory(grade).filter((a) => Date.parse(a.createdAt) < today);
  const last = earlier.pop();
  if (!last) return undefined;
  return {
    ...grade,
    ...last,
    attempts: earlier,
    // How well each skill went that time isn't known any more, so the points alone decide (skillScoreForTask).
    tasks: (grade.tasks ?? []).map((task) => ({
      ...task,
      score: last.totalScore,
      maxScore: last.maxScore,
      skills: (task.skills ?? []).map((tag) => ({ ...tag, performance: undefined as never })),
    })),
  };
}

const percent = (score: number, max: number) => (max > 0 ? Math.min(100, Math.max(0, (score / max) * 100)) : undefined);

const subjectOf = (grade: RevisionGradingResult): Subject => grade.subject || 'math';

interface SkillState {
  /** The newest task with the skill: when, and how well the skill went. */
  ms: number;
  score: number;
}

/** Every skill's newest result, by `<subject>:<skill>`. */
function skillStates(grades: RevisionGradingResult[]): Map<string, SkillState> {
  const states = new Map<string, SkillState>();
  for (const grade of grades) {
    const ms = Date.parse(grade.createdAt);
    if (!Number.isFinite(ms)) continue;
    for (const task of grade.tasks ?? []) {
      const pct = percent(task.score, task.maxScore);
      if (pct === undefined) continue;
      for (const tag of task.skills ?? []) {
        if (!tag?.skill) continue;
        const key = `${subjectOf(grade)}:${tag.skill}`;
        const state = states.get(key);
        if (!state || ms > state.ms) states.set(key, { ms, score: skillScoreForTask(pct, tag.performance) });
      }
    }
  }
  return states;
}

function skillDueAt({ ms, score }: SkillState): number {
  const days = score < 50 ? SKILL_DUE_DAYS.weak : score <= 80 ? SKILL_DUE_DAYS.middling : SKILL_DUE_DAYS.strong;
  return dayStart(ms, days);
}

interface Candidate {
  key: string;
  subject: Subject;
  skill: string;
  skillScore: number;
  percent: number;
  points: number;
  ms: number;
}

function candidates(grades: RevisionGradingResult[], now: number): Candidate[] {
  const states = skillStates(grades);
  const found: Candidate[] = [];
  for (const grade of grades) {
    const key = valkolakkiTaskKey(grade);
    const pct = percent(grade.totalScore, grade.maxScore);
    const ms = Date.parse(grade.createdAt);
    if (!key || !valkolakkiExamUrl(grade.examKey) || pct === undefined || !Number.isFinite(ms)) continue;
    if (grade.confidence === 'Low' || retryDueAt(grade) > now) continue;
    if (pct >= PRACTICE_RULE.masteredFrom && dayStart(ms, SKILL_DUE_DAYS.strong) > now) continue;
    // The task's weakest skill that is due.
    let skill: string | undefined;
    let skillScore = Infinity;
    for (const task of grade.tasks ?? []) {
      for (const tag of task.skills ?? []) {
        const state = states.get(`${subjectOf(grade)}:${tag?.skill}`);
        if (!state || skillDueAt(state) > now || state.score >= skillScore) continue;
        skill = tag.skill;
        skillScore = state.score;
      }
    }
    if (skill === undefined) continue;
    found.push({ key, subject: subjectOf(grade), skill, skillScore, percent: pct, points: grade.maxScore, ms });
  }
  // Weakest skill first; then the task that went worst, then the one done longest ago.
  return found.sort(
    (a, b) => a.skillScore - b.skillScore || a.percent - b.percent || a.ms - b.ms || a.key.localeCompare(b.key)
  );
}

function choose(pool: Candidate[], budget: number): Candidate[] {
  const sheet: Candidate[] = [];
  const left = [...pool];
  const used = new Set<string>();
  const skillOf = (c: Candidate) => `${c.subject}:${c.skill}`;
  let points = 0;
  for (;;) {
    const last = sheet[sheet.length - 1];
    const fits = left.filter((c) => !last || (points + c.points <= budget && skillOf(c) !== skillOf(last)));
    if (fits.length === 0) return sheet;
    // `left` is sorted, so the first with the fewest marks against it is the most needed one.
    const marks = (c: Candidate) => (last?.subject === c.subject ? 1 : 0) + (used.has(skillOf(c)) ? 2 : 0);
    const next = fits.reduce((best, c) => (marks(c) < marks(best) ? c : best));
    sheet.push(next);
    used.add(skillOf(next));
    points += next.points;
    left.splice(left.indexOf(next), 1);
  }
}

/** Today's tasks in the order to do them; empty when nothing is due. */
export function dailySheet(
  grades: RevisionGradingResult[],
  { now, budgetPoints = DAILY_SHEET_POINTS, keep }: DailySheetOptions
): DailySheetItem[] {
  const today = dayStart(now.getTime());
  const past = latestGradePerTask(
    grades.map((g) => beforeToday(g, today)).filter((g): g is RevisionGradingResult => g !== undefined)
  );
  const pool = candidates(past, now.getTime());

  const latest = new Map<string, RevisionGradingResult>();
  for (const grade of latestGradePerTask(grades)) {
    const key = valkolakkiTaskKey(grade);
    if (key) latest.set(key, grade);
  }
  const item = (key: string): DailySheetItem | undefined => {
    const grade = latest.get(key);
    const url = valkolakkiExamUrl(grade?.examKey);
    if (!grade || !url) return undefined;
    return {
      key,
      subject: subjectOf(grade),
      grade,
      url,
      points: grade.maxScore,
      skill: pool.find((c) => c.key === key)?.skill ?? grade.tasks?.[0]?.skills?.[0]?.skill,
      done: Date.parse(grade.createdAt) >= today,
    };
  };
  const items = (keys: string[]) => keys.map(item).filter((i): i is DailySheetItem => i !== undefined);

  const kept = items([...new Set(keep ?? [])]);
  return kept.length > 0 ? kept : items(choose(pool, budgetPoints).map((c) => c.key));
}

/** About how long `points` take in the exam, in minutes, to the nearest 5. */
export function sheetMinutes(points: number): number {
  return Math.max(5, Math.round((points * MINUTES_PER_POINT) / 5) * 5);
}
