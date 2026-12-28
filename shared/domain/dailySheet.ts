/**
 * S13: today's sheet, a short set of real YO tasks to do today (the app's "Tänään" card). Chosen by code from the
 * saved grades and the task index (T28), not by a model:
 *
 * - The budget is in points: a YO exam gives about 3 minutes per point (6 h for 120 p), so 15 points is about 45 min.
 * - A skill comes due by its score on the newest task that has it (`SKILL_DUE_DAYS`); the weakest due skill goes first.
 * - A task comes back only when it has rested (`retryDueAt`), and one that went well (90 % or more) after 21 days.
 *   A low-confidence grade never does: its points may be wrong, so the practice queue asks to check it instead.
 * - T28: a task never done, from an exam that was opened on Valkolakki, goes before a task done before when they train
 *   an equally weak skill. Only from exam types with a grade, so long and short math don't mix, and only for a skill
 *   that has a grade: one without any may not have been taught yet. Of a task in parts only the first undone one (3.1
 *   before 3.2), since a later part often needs the result of an earlier one.
 * - No two tasks in a row train the same skill, and subjects alternate when more than one has something due.
 * - Grades made today don't change the choice, they only mark their task done.
 */
import type { RevisionGradingResult, Subject, TaskIndexEntry } from '@contract/types';
import { answeredAt, attemptHistory, latestGradePerTask, valkolakkiTaskKey } from './attempts';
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
  examKey: string;
  examTitle?: string;
  /** The task's number, e.g. "8" or "2.1". */
  taskId: string;
  /** The task's newest grade: today's when `done`, else the earlier one. Missing for a task never done (T28). */
  grade?: RevisionGradingResult;
  /** The task's exam on Valkolakki. */
  url: string;
  /** The most points the task gives. */
  points: number;
  /** The skill it was chosen for. Show it only once the task is done: finding the method is part of the exercise. */
  skill?: string;
  /** True when the task was done today. Grading an older answer again today isn't doing it (T22). */
  done: boolean;
}

export interface DailySheetOptions {
  now: Date;
  budgetPoints?: number;
  /** T28: the tasks of the exams opened on Valkolakki (`GET /api/task-index`), for tasks never done. */
  index?: TaskIndexEntry[];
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
    correction: undefined, // It was made for today's grade; `last` has its own corrected score.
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
    const ms = Date.parse(answeredAt(grade));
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
  /** T28: a task without a grade. */
  isNew: boolean;
  percent: number;
  points: number;
  ms: number;
}

/** "valkolakki:matematiikka-pitka/kevat-2025" → "matematiikka-pitka": which exam it is, whatever the year. */
const examType = (examKey: string) => examKey.replace(/\/.*$/, '');

const indexKey = (entry: TaskIndexEntry) => `${entry.examKey}#${entry.taskId}`;

/** T28: of each task's parts (3.1, 3.2, …), the first one that isn't in `done`. */
function firstUndoneParts(index: TaskIndexEntry[], done: Set<string | undefined>): TaskIndexEntry[] {
  const first = new Map<string, TaskIndexEntry>();
  for (const entry of index) {
    if (done.has(indexKey(entry))) continue;
    const task = `${entry.examKey}#${entry.taskId.split('.')[0]}`;
    const current = first.get(task);
    if (!current || entry.taskId.localeCompare(current.taskId, 'en', { numeric: true }) < 0) first.set(task, entry);
  }
  return [...first.values()];
}

/** T28: the tasks of opened exams that have no grade in `grades` and train a skill that is due. */
function newCandidates(
  grades: RevisionGradingResult[],
  index: TaskIndexEntry[],
  states: Map<string, SkillState>,
  now: number
): Candidate[] {
  const done = new Set(grades.map(valkolakkiTaskKey));
  const types = new Set(grades.flatMap((g) => (g.source === 'valkolakki' && g.examKey ? [examType(g.examKey)] : [])));
  const found: Candidate[] = [];
  for (const entry of firstUndoneParts(index, done)) {
    const key = indexKey(entry);
    const { subject, maxScore: points } = entry;
    const skill = entry.skills[0];
    if (!skill || !points || !types.has(examType(entry.examKey))) continue;
    const state = states.get(`${subject}:${skill}`);
    if (!valkolakkiExamUrl(entry.examKey) || !state || skillDueAt(state) > now) continue;
    found.push({ key, subject, skill, skillScore: state.score, isNew: true, percent: 0, points, ms: 0 });
  }
  return found;
}

function candidates(grades: RevisionGradingResult[], index: TaskIndexEntry[], now: number): Candidate[] {
  const states = skillStates(grades);
  const found = newCandidates(grades, index, states, now);
  for (const grade of grades) {
    const key = valkolakkiTaskKey(grade);
    const pct = percent(grade.totalScore, grade.maxScore);
    const ms = Date.parse(answeredAt(grade));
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
    const points = grade.maxScore;
    found.push({ key, subject: subjectOf(grade), skill, skillScore, isNew: false, percent: pct, points, ms });
  }
  // Weakest skill first; then a new task; then the task that went worst, then the one done longest ago.
  return found.sort(
    (a, b) =>
      a.skillScore - b.skillScore ||
      Number(b.isNew) - Number(a.isNew) ||
      a.percent - b.percent ||
      a.ms - b.ms ||
      a.key.localeCompare(b.key, 'en', { numeric: true })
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
  { now, budgetPoints = DAILY_SHEET_POINTS, index = [], keep }: DailySheetOptions
): DailySheetItem[] {
  const today = dayStart(now.getTime());
  const past = latestGradePerTask(
    grades.map((g) => beforeToday(g, today)).filter((g): g is RevisionGradingResult => g !== undefined)
  );
  const pool = candidates(past, index, now.getTime());

  const latest = new Map<string, RevisionGradingResult>();
  for (const grade of latestGradePerTask(grades)) {
    const key = valkolakkiTaskKey(grade);
    if (key) latest.set(key, grade);
  }
  const entries = new Map(index.map((entry) => [indexKey(entry), entry]));
  const item = (key: string): DailySheetItem | undefined => {
    const grade = latest.get(key);
    const entry = entries.get(key);
    const examKey = grade?.examKey ?? entry?.examKey;
    const taskId = grade?.tasks[0].taskId ?? entry?.taskId;
    const points = grade?.maxScore ?? entry?.maxScore;
    const url = valkolakkiExamUrl(examKey);
    if (!examKey || !taskId || points === undefined || !url) return undefined;
    return {
      key,
      subject: grade ? subjectOf(grade) : entry!.subject,
      examKey,
      examTitle: grade?.examTitle ?? entry?.examTitle,
      taskId,
      grade,
      url,
      points,
      skill: pool.find((c) => c.key === key)?.skill ?? grade?.tasks[0].skills?.[0]?.skill ?? entry?.skills[0],
      done: grade !== undefined && Date.parse(answeredAt(grade)) >= today,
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
