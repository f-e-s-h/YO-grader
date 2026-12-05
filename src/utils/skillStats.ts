import { RevisionGradingResult, SkillStat, Subject, ConfidenceLevel, SkillEvidenceItem } from '../types';
import { MATH_SKILLS, PHYSICS_SKILLS, CHEMISTRY_SKILLS } from '../constants/skills';
import { matchTaskSkill, inferSkillFromText } from './skillMapping';

export function calculateConfidence(observations: number): ConfidenceLevel {
  if (observations <= 2) return 'Low';
  if (observations <= 5) return 'Medium';
  return 'High';
}

const SKILLS_BY_SUBJECT: Record<Subject, readonly string[]> = {
  math: MATH_SKILLS,
  physics: PHYSICS_SKILLS,
  chemistry: CHEMISTRY_SKILLS,
};

/**
 * Per-skill performance across all graded answers: the average percentage of the tasks that
 * exercised the skill, how many tasks that is, and those tasks newest first.
 */
export function computeSkillStatistics(grades: RevisionGradingResult[], subjectFilter: Subject | 'all' = 'all'): SkillStat[] {
  const subjects = subjectFilter === 'all' ? (Object.keys(SKILLS_BY_SUBJECT) as Subject[]) : [subjectFilter];
  const results: SkillStat[] = [];

  for (const subject of subjects) {
    for (const skill of SKILLS_BY_SUBJECT[subject]) {
      let totalPercentage = 0;
      const evidences: SkillEvidenceItem[] = [];

      for (const grade of grades) {
        if ((grade.subject || 'math') !== subject) continue;

        for (const task of grade.tasks || []) {
          if (task.status === 'not_attempted' && task.score === 0) continue;

          // Match the task's skill tags. Only an untagged task gets its skill inferred from the feedback
          // text: the inference falls back to a default skill, so using it on tagged tasks would count
          // every task towards that default.
          const tags = task.skills || [];
          const matched =
            tags.length > 0
              ? tags.some((s) => matchTaskSkill(s, skill, subject))
              : inferSkillFromText(
                  `${task.taskTitle || ''} ${grade.taskLabel || ''} ${task.whatIsCorrect || ''} ${task.correctApproach || ''} ${task.pointsLostExplanation || ''}`,
                  subject
                ) === skill;
          if (!matched) continue;

          const maxScore = task.maxScore > 0 ? task.maxScore : grade.maxScore > 0 ? grade.maxScore : 6;
          const percentage = Math.min(100, Math.max(0, (task.score / maxScore) * 100));
          totalPercentage += percentage;
          evidences.push({
            id: `${grade.id}_task_${task.taskId}`,
            sourceTitle: grade.examTitle ? `${grade.examTitle} · Tehtävä ${task.taskId}` : grade.taskLabel || `Tehtävä ${task.taskId}`,
            score: task.score,
            maxScore,
            percentage: Math.round(percentage),
            date: grade.createdAt,
            notes: task.whatIsCorrect || task.pointsLostExplanation,
          });
        }
      }

      evidences.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      const observations = evidences.length;
      const averagePerformance = observations > 0 ? Math.round(totalPercentage / observations) : 0;

      results.push({
        skill,
        subject,
        averagePerformance,
        observations,
        confidence: calculateConfidence(observations),
        statusType:
          observations <= 2 ? 'insufficient_evidence' : averagePerformance < 65 ? 'weak_performance' : 'solid_performance',
        recentEvidences: evidences,
      });
    }
  }

  // Weakest observed skills first; skills without any evidence last.
  results.sort((a, b) => {
    if (a.observations === 0 && b.observations > 0) return 1;
    if (b.observations === 0 && a.observations > 0) return -1;
    if (a.averagePerformance !== b.averagePerformance) return a.averagePerformance - b.averagePerformance;
    return b.observations - a.observations;
  });
  return results;
}
