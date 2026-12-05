import { GradedExam, RevisionGradingResult, SkillStat, Subject, ConfidenceLevel, SkillEvidenceItem } from '../types';
import { MATH_SKILLS, PHYSICS_SKILLS, CHEMISTRY_SKILLS } from '../constants/skills';
import { matchTaskSkill, inferSkillFromText } from './skillMapping';

export function calculateConfidence(observations: number): ConfidenceLevel {
  if (observations <= 2) return 'Low';
  if (observations <= 5) return 'Medium';
  return 'High';
}

export function computeSkillStatistics(
  exams: GradedExam[],
  revisionsOrSubjectFilter?: RevisionGradingResult[] | Subject | 'all',
  filterOrIncludeRevisions?: Subject | 'all' | boolean,
  maybeIncludeRevisions?: boolean
): SkillStat[] {
  // Normalize overloaded arguments
  let actualRevisions: RevisionGradingResult[] = [];
  let subjectFilter: Subject | 'all' = 'all';
  let includeRevisions = true;

  if (Array.isArray(revisionsOrSubjectFilter)) {
    actualRevisions = revisionsOrSubjectFilter;
    if (typeof filterOrIncludeRevisions === 'string') {
      subjectFilter = filterOrIncludeRevisions;
    }
    if (typeof maybeIncludeRevisions === 'boolean') {
      includeRevisions = maybeIncludeRevisions;
    }
  } else if (typeof revisionsOrSubjectFilter === 'string') {
    subjectFilter = revisionsOrSubjectFilter;
    if (typeof filterOrIncludeRevisions === 'boolean') {
      includeRevisions = filterOrIncludeRevisions;
    }
  }

  // Determine relevant skills based on subject filter
  const skillsToTrack: { skill: string; subject: Subject }[] = [];

  if (subjectFilter === 'all' || subjectFilter === 'math') {
    for (const skill of MATH_SKILLS) {
      skillsToTrack.push({ skill, subject: 'math' });
    }
  }

  if (subjectFilter === 'all' || subjectFilter === 'physics') {
    for (const skill of PHYSICS_SKILLS) {
      skillsToTrack.push({ skill, subject: 'physics' });
    }
  }

  if (subjectFilter === 'all' || subjectFilter === 'chemistry') {
    for (const skill of CHEMISTRY_SKILLS) {
      skillsToTrack.push({ skill, subject: 'chemistry' });
    }
  }

  const results: SkillStat[] = [];

  for (const item of skillsToTrack) {
    let totalScorePercentage = 0;
    let count = 0;
    let examObservations = 0;
    let revisionObservations = 0;
    const recentEvidences: SkillEvidenceItem[] = [];

    // 1. Process tasks from full stored exams
    for (const exam of exams) {
      if (exam.exam.subject !== item.subject) continue;

      for (const task of exam.tasks || []) {
        // Skip unattempted tasks if they don't provide evidence
        if (task.status === 'not_attempted' && task.score === 0) {
          continue;
        }

        // Match skills either through explicit tags or canonical synonym / inference fallback
        const hasSkillMatch = (task.skills && task.skills.length > 0)
          ? task.skills.some((s: any) => matchTaskSkill(s, item.skill, item.subject))
          : inferSkillFromText(
              `Tehtävä ${task.taskId || ''} ${task.gradingExplanation || ''}`,
              item.subject
            ) === item.skill;

        if (hasSkillMatch) {
          count++;
          examObservations++;
          const maxScore = task.maxScore > 0 ? task.maxScore : 12;
          const pct = Math.min(100, Math.max(0, (task.score / maxScore) * 100));
          totalScorePercentage += pct;

          const seasonLabel = exam.exam.season === 'spring' ? 'Kevät' : 'Syksy';
          const yearLabel = exam.exam.year ? `${exam.exam.year}` : '';
          recentEvidences.push({
            id: `exam_${exam.id}_task_${task.taskId}`,
            type: 'exam',
            sourceTitle: `${yearLabel} ${seasonLabel} · Tehtävä ${task.taskId}`,
            score: task.score,
            maxScore,
            percentage: Math.round(pct),
            date: exam.createdAt,
            notes: task.gradingExplanation,
          });
        }
      }
    }

    // 2. Process tasks from targeted problem revisions
    if (includeRevisions) {
      for (const rev of actualRevisions) {
        // Match subject if present (default to math if undefined)
        const revSubject = rev.subject || 'math';
        if (revSubject !== item.subject) continue;

        for (const task of rev.tasks || []) {
          if (task.status === 'not_attempted' && task.score === 0) {
            continue;
          }

          // Match skills either through explicit tags (canonical or synonym) or fallback inference
          let matched = false;
          if (task.skills && task.skills.length > 0) {
            matched = task.skills.some((s: any) => matchTaskSkill(s, item.skill, item.subject));
          }

          // Fallback inference if skills array didn't match or was empty
          if (!matched) {
            const contextText = `${task.taskTitle || ''} ${rev.taskLabel || ''} ${task.whatIsCorrect || ''} ${task.correctApproach || ''} ${task.pointsLostExplanation || ''}`;
            matched = inferSkillFromText(contextText, item.subject) === item.skill;
          }

          if (matched) {
            count++;
            revisionObservations++;
            const maxScore = task.maxScore > 0 ? task.maxScore : (rev.maxScore > 0 ? rev.maxScore : 6);
            const pct = Math.min(100, Math.max(0, (task.score / maxScore) * 100));
            totalScorePercentage += pct;

            const label = rev.taskLabel || `Tehtävä ${task.taskId}`;
            recentEvidences.push({
              id: `rev_${rev.id}_task_${task.taskId}`,
              type: 'revision',
              sourceTitle: `Uusintaharjoitus · ${label}`,
              score: task.score,
              maxScore,
              percentage: Math.round(pct),
              date: rev.createdAt,
              deltaVerdict: task.deltaVerdict,
              notes: task.whatIsCorrect || task.pointsLostExplanation,
            });
          }
        }
      }
    }

    // Sort evidence history newest first
    recentEvidences.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const observations = count;
    const averagePerformance = observations > 0 ? Math.round(totalScorePercentage / observations) : 0;
    const confidence = calculateConfidence(observations);

    let statusType: SkillStat['statusType'] = 'solid_performance';
    if (observations <= 2) {
      statusType = 'insufficient_evidence';
    } else if (averagePerformance < 65) {
      statusType = 'weak_performance';
    } else {
      statusType = 'solid_performance';
    }

    results.push({
      skill: item.skill,
      subject: item.subject,
      averagePerformance,
      observations,
      confidence,
      statusType,
      examObservations,
      revisionObservations,
      recentEvidences,
    });
  }

  // Sort by lowest performance first
  // Put 0-observation skills after observed ones or sort strictly by averagePerformance
  results.sort((a, b) => {
    if (a.observations === 0 && b.observations > 0) return 1;
    if (b.observations === 0 && a.observations > 0) return -1;
    if (a.averagePerformance !== b.averagePerformance) {
      return a.averagePerformance - b.averagePerformance;
    }
    return b.observations - a.observations;
  });

  return results;
}
