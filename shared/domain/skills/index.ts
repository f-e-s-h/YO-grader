/**
 * Skills: the canonical skill keys per subject, their labels, and how free-text phrases and task
 * text map onto them. Each subject's data lives in its own file (math.ts, physics.ts,
 * chemistry.ts), the labels in labels.ts; this file combines them and keeps the cross-subject lookup order.
 */
import type { GradedRevisionTask, Subject, TaskSkill } from '@contract/types';
import { MATH_SKILLS, MATH_SKILL_SYNONYMS, inferMathSkill, mathPartialMatch } from './math';
import { PHYSICS_SKILLS, PHYSICS_SKILL_SYNONYMS, inferPhysicsSkill, physicsPartialMatch } from './physics';
import { CHEMISTRY_SKILLS, canonicalizeChemistrySkill, inferChemistrySkill } from './chemistry';

export { MATH_SKILLS, PHYSICS_SKILLS, CHEMISTRY_SKILLS };
export { SKILL_LABELS, skillLabel } from './labels';

export const SUBJECTS = ['math', 'physics', 'chemistry'] as const;

export const SKILLS_BY_SUBJECT: Record<(typeof SUBJECTS)[number], readonly string[]> = {
  math: MATH_SKILLS,
  physics: PHYSICS_SKILLS,
  chemistry: CHEMISTRY_SKILLS,
};

/**
 * Normalizes a raw skill string by converting to lowercase, replacing hyphens/spaces with underscores,
 * and trimming whitespace.
 */
export function normalizeSkillKey(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .toLowerCase()
    .trim()
    .replace(/[\(\)\[\]]/g, '')
    .replace(/[\s\-]+/g, '_');
}

/**
 * Resolves a raw skill phrase, tag or synonym into a canonical skill key.
 *
 * With a subject, the result is always one of SKILLS_BY_SUBJECT[subject], or null when nothing in
 * that subject matches (S2): a physics "differential equations" is null, not the math `calculus`,
 * which the physics Skills page would silently drop. Callers fall back to inference when every tag
 * of a task is null (see resolveTaskSkills). Lookup order for math and physics: the subject's own
 * keys, its synonyms, the other subject's synonyms, then the subject's partial patterns before the
 * other subject's; the first candidate in the subject's list wins. Chemistry only uses chemistry
 * patterns. Without a subject, any known key is accepted (math first, as before).
 */
export function canonicalizeSkill(rawSkill: string, subject?: Subject): string | null {
  if (!rawSkill || typeof rawSkill !== 'string') return null;

  const normalized = normalizeSkillKey(rawSkill);
  if (!normalized) return null;

  // Chemistry has its own skill set; never fall through to math/physics synonyms.
  if (subject === 'chemistry') return canonicalizeChemistrySkill(normalized);

  if (subject === 'math' || subject === 'physics') {
    const allowed: readonly string[] = SKILLS_BY_SUBJECT[subject];
    const ownSynonyms = subject === 'math' ? MATH_SKILL_SYNONYMS : PHYSICS_SKILL_SYNONYMS;
    const otherSynonyms = subject === 'math' ? PHYSICS_SKILL_SYNONYMS : MATH_SKILL_SYNONYMS;
    const partials =
      subject === 'math' ? [mathPartialMatch, physicsPartialMatch] : [physicsPartialMatch, mathPartialMatch];
    const candidates = [
      () => normalized,
      () => ownSynonyms[normalized],
      () => otherSynonyms[normalized],
      ...partials.map((match) => () => match(normalized)),
    ];
    for (const candidate of candidates) {
      const skill = candidate();
      if (skill && allowed.includes(skill)) return skill;
    }
    return null;
  }

  // No subject: any known key, math first.
  if (MATH_SKILLS.includes(normalized as any)) return normalized;
  if (PHYSICS_SKILLS.includes(normalized as any)) return normalized;
  if (CHEMISTRY_SKILLS.includes(normalized as any)) return normalized;
  if (MATH_SKILL_SYNONYMS[normalized]) return MATH_SKILL_SYNONYMS[normalized];
  if (PHYSICS_SKILL_SYNONYMS[normalized]) return PHYSICS_SKILL_SYNONYMS[normalized];

  // Partial substring matches: math patterns first, then physics.
  return mathPartialMatch(normalized) ?? physicsPartialMatch(normalized);
}

/** From weakest to strongest. */
const TASK_PERFORMANCES: readonly TaskSkill['performance'][] = ['weak', 'adequate', 'strong'];

/**
 * The canonical skill tags of one task: each raw tag (a string or { skill, performance }) is
 * canonicalized for the subject, nulls are dropped, and a missing or unknown performance becomes
 * `fallbackPerformance`. A skill tagged more than once is kept once, in its first place, with its weakest
 * performance (as when a task's subtasks share a skill). When no tag maps, the task gets one inferred skill instead
 * (inferTaskSkill), so a task never ends up without a skill or with a key of another subject.
 * For the server's storage normalization and grading (they do this inline today).
 */
export function resolveTaskSkills(
  rawTags: unknown,
  task: Pick<GradedRevisionTask, 'taskTitle' | 'whatIsCorrect' | 'correctApproach' | 'pointsLostExplanation'>,
  subject: Subject,
  fallbackPerformance: TaskSkill['performance'],
  label?: string
): TaskSkill[] {
  const skills: TaskSkill[] = [];
  for (const tag of Array.isArray(rawTags) ? rawTags : []) {
    const raw = typeof tag === 'string' ? tag : (tag as { skill?: unknown } | null)?.skill;
    const skill = typeof raw === 'string' ? canonicalizeSkill(raw, subject) : null;
    if (!skill) continue;
    const rawPerformance = (tag as { performance?: unknown } | null)?.performance;
    const performance = TASK_PERFORMANCES.find((p) => p === rawPerformance) ?? fallbackPerformance;
    const known = skills.find((s) => s.skill === skill);
    if (!known) skills.push({ skill, performance });
    else if (TASK_PERFORMANCES.indexOf(performance) < TASK_PERFORMANCES.indexOf(known.performance))
      known.performance = performance;
  }
  if (skills.length === 0) {
    skills.push({ skill: inferTaskSkill(task, subject, label), performance: fallbackPerformance });
  }
  return skills;
}

/** How a skill tag rates one task's result: full points strong, at least half adequate. */
export function performanceFromScore(score: number, maxScore: number): TaskSkill['performance'] {
  return score >= maxScore ? 'strong' : score >= maxScore * 0.5 ? 'adequate' : 'weak';
}

/** Infers the one skill of a task that has no skill tags, from its title and feedback text. */
export function inferTaskSkill(
  task: Pick<GradedRevisionTask, 'taskTitle' | 'whatIsCorrect' | 'correctApproach' | 'pointsLostExplanation'>,
  subject: Subject,
  label?: string
): string {
  return inferSkillFromText(
    `${task.taskTitle || ''} ${label || ''} ${task.whatIsCorrect || ''} ${task.correctApproach || ''} ${task.pointsLostExplanation || ''}`,
    subject
  );
}

/**
 * Deterministic LOPS pattern matching to infer canonical skill from task text
 * when task.skills is empty or has no recognizable skills.
 */
export function inferSkillFromText(text: string, subject: Subject): string {
  const clean = (text || '').toLowerCase();

  if (subject === 'math') return inferMathSkill(clean);
  if (subject === 'chemistry') return inferChemistrySkill(clean);
  return inferPhysicsSkill(clean);
}
