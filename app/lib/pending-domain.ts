/**
 * Temporary stand-ins for exports the domain lane adds in Round 2 (see app/CLAUDE.md). Delete each one when the
 * real export lands.
 */

/**
 * A skill counts as mastered when its statusType is 'solid_performance' and its average is at least this.
 * TODO(Round 2): replace with SKILL_THRESHOLDS from @domain/skillStats (S3) and delete this constant.
 */
export const MASTERED_MIN_PERCENT = 70;
