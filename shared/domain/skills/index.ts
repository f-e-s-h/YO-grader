/**
 * Skills: the canonical skill keys per subject, their labels, and how free-text phrases and task
 * text map onto them. Each subject's data lives in its own file (math.ts, physics.ts,
 * chemistry.ts); this file combines them and keeps the cross-subject lookup order.
 */
import type { GradedRevisionTask, Subject, TaskSkill } from '@contract/types';
import { MATH_SKILLS, MATH_SKILL_LABELS, MATH_SKILL_SYNONYMS, inferMathSkill, mathPartialMatch } from './math';
import {
  PHYSICS_SKILLS,
  PHYSICS_SKILL_LABELS,
  PHYSICS_SKILL_SYNONYMS,
  inferPhysicsSkill,
  physicsPartialMatch,
} from './physics';
import { CHEMISTRY_SKILLS, CHEMISTRY_SKILL_LABELS, canonicalizeChemistrySkill, inferChemistrySkill } from './chemistry';

export { MATH_SKILLS, PHYSICS_SKILLS, CHEMISTRY_SKILLS };

export const SUBJECTS = ['math', 'physics', 'chemistry'] as const;

export const SKILLS_BY_SUBJECT: Record<(typeof SUBJECTS)[number], readonly string[]> = {
  math: MATH_SKILLS,
  physics: PHYSICS_SKILLS,
  chemistry: CHEMISTRY_SKILLS,
};

export const SKILL_LABELS: Record<string, string> = {
  ...MATH_SKILL_LABELS,
  ...PHYSICS_SKILL_LABELS,
  ...CHEMISTRY_SKILL_LABELS,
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
 * Resolves any raw skill phrase, tag, or synonym into a canonical YTL skill key.
 */
export function canonicalizeSkill(rawSkill: string, subject?: Subject): string | null {
  if (!rawSkill || typeof rawSkill !== 'string') return null;

  const normalized = normalizeSkillKey(rawSkill);
  if (!normalized) return null;

  // Chemistry has its own skill set; never fall through to math/physics synonyms.
  if (subject === 'chemistry') return canonicalizeChemistrySkill(normalized);

  // Direct check if it's already one of the canonical skills
  if (MATH_SKILLS.includes(normalized as any)) return normalized;
  if (PHYSICS_SKILLS.includes(normalized as any)) return normalized;
  if (!subject && CHEMISTRY_SKILLS.includes(normalized as any)) return normalized;

  // Check subject-specific synonyms first if subject known
  if (subject === 'math') {
    if (MATH_SKILL_SYNONYMS[normalized]) return MATH_SKILL_SYNONYMS[normalized];
  } else if (subject === 'physics') {
    if (PHYSICS_SKILL_SYNONYMS[normalized]) return PHYSICS_SKILL_SYNONYMS[normalized];
  }

  // Cross-check in both synonym dictionaries
  if (MATH_SKILL_SYNONYMS[normalized]) return MATH_SKILL_SYNONYMS[normalized];
  if (PHYSICS_SKILL_SYNONYMS[normalized]) return PHYSICS_SKILL_SYNONYMS[normalized];

  // Partial substring matches: math patterns first, then physics, whatever the subject.
  return mathPartialMatch(normalized) ?? physicsPartialMatch(normalized);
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
