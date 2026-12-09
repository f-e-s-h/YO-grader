/** Badge colours for a score: green for full points, amber for at least half, red below that. */
export function scoreToneClass(score: number, maxScore: number): string {
  if (score >= maxScore) return 'bg-emerald-100 text-emerald-800';
  if (score >= maxScore * 0.5) return 'bg-amber-100 text-amber-800';
  return 'bg-rose-100 text-rose-800';
}
