import { SkillStat } from '@contract/types';
// TODO(Round 2): use SKILL_THRESHOLDS from @domain/skillStats (S3) instead of this stand-in.
import { MASTERED_MIN_PERCENT } from './pending-domain';

export type SkillStatus = 'no_data' | 'insufficient' | 'weak' | 'fair' | 'mastered';

/** One status per row, taken from row.statusType, so the counts, the filter and the row badges always agree. */
export function skillStatus(row: SkillStat): SkillStatus {
  if (row.observations === 0) return 'no_data';
  if (row.statusType === 'insufficient_evidence') return 'insufficient';
  if (row.statusType === 'weak_performance') return 'weak';
  return row.averagePerformance >= MASTERED_MIN_PERCENT ? 'mastered' : 'fair';
}

export function isMastered(row: SkillStat): boolean {
  return skillStatus(row) === 'mastered';
}

export function needsWork(row: SkillStat): boolean {
  return skillStatus(row) === 'weak';
}
