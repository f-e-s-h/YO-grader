import { SkillStat } from '@contract/types';
import { SKILL_THRESHOLDS } from '@domain/skillStats';

export type SkillStatus = 'no_data' | 'insufficient' | 'weak' | 'fair' | 'mastered';

/**
 * One status per row, taken from row.statusType (computed by classifySkill in @domain/skillStats), so the counts,
 * the filter and the row badges always agree. A solid row is mastered from SKILL_THRESHOLDS.masteredFrom %.
 */
export function skillStatus(row: SkillStat): SkillStatus {
  if (row.observations === 0) return 'no_data';
  if (row.statusType === 'insufficient_evidence') return 'insufficient';
  if (row.statusType === 'weak_performance') return 'weak';
  return row.averagePerformance >= SKILL_THRESHOLDS.masteredFrom ? 'mastered' : 'fair';
}

export function isMastered(row: SkillStat): boolean {
  return skillStatus(row) === 'mastered';
}

export function needsWork(row: SkillStat): boolean {
  return skillStatus(row) === 'weak';
}
