import { RevisionGradingResult, SkillStat, Subject, ConfidenceLevel, SkillEvidenceItem } from '../types';
import { SKILLS_BY_SUBJECT, SUBJECTS } from '../constants/skills';

export function calculateConfidence(observations: number): ConfidenceLevel {
  if (observations <= 2) return 'Low';
  if (observations <= 5) return 'Medium';
  return 'High';
}

/**
 * Per-skill performance across all graded answers: the average percentage of the tasks tagged with
 * the skill, how many tasks that is, and those tasks newest first. The server sends every task with
 * canonical skill tags (an untagged older task gets an inferred one), so tags are matched exactly.
 */
export function computeSkillStatistics(
  grades: RevisionGradingResult[],
  subjectFilter: Subject | 'all' = 'all'
): SkillStat[] {
  const subjects: readonly Subject[] = subjectFilter === 'all' ? SUBJECTS : [subjectFilter];
  const bySkill = new Map<string, { total: number; evidences: SkillEvidenceItem[] }>();

  for (const grade of grades) {
    const subject = grade.subject || 'math';
    if (!subjects.includes(subject)) continue;

    for (const task of grade.tasks || []) {
      if (task.status === 'not_attempted' && task.score === 0) continue;

      const maxScore = task.maxScore > 0 ? task.maxScore : grade.maxScore > 0 ? grade.maxScore : 6;
      const percentage = Math.min(100, Math.max(0, (task.score / maxScore) * 100));
      const evidence: SkillEvidenceItem = {
        id: `${grade.id}_task_${task.taskId}`,
        sourceTitle: grade.examTitle
          ? `${grade.examTitle} · Task ${task.taskId}`
          : grade.taskLabel || `Task ${task.taskId}`,
        score: task.score,
        maxScore,
        percentage: Math.round(percentage),
        date: grade.createdAt,
        notes: task.whatIsCorrect || task.pointsLostExplanation,
      };

      for (const skill of new Set((task.skills || []).map((s) => s.skill))) {
        const key = `${subject}:${skill}`;
        let entry = bySkill.get(key);
        if (!entry) bySkill.set(key, (entry = { total: 0, evidences: [] }));
        entry.total += percentage;
        entry.evidences.push(evidence);
      }
    }
  }

  const results: SkillStat[] = subjects.flatMap((subject) =>
    SKILLS_BY_SUBJECT[subject].map((skill) => {
      const { total, evidences } = bySkill.get(`${subject}:${skill}`) || { total: 0, evidences: [] };
      evidences.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      const observations = evidences.length;
      const averagePerformance = observations > 0 ? Math.round(total / observations) : 0;
      return {
        skill,
        subject,
        averagePerformance,
        observations,
        confidence: calculateConfidence(observations),
        statusType:
          observations <= 2
            ? 'insufficient_evidence'
            : averagePerformance < 65
              ? 'weak_performance'
              : 'solid_performance',
        recentEvidences: evidences,
      };
    })
  );

  // Weakest observed skills first; skills without any evidence last.
  results.sort((a, b) => {
    if (a.observations === 0 && b.observations > 0) return 1;
    if (b.observations === 0 && a.observations > 0) return -1;
    if (a.averagePerformance !== b.averagePerformance) return a.averagePerformance - b.averagePerformance;
    return b.observations - a.observations;
  });
  return results;
}
