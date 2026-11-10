import {
  ParsedExamTask,
  SkillStat,
  RecommendedTaskMatch,
  RecommendationTier,
  ConfidenceLevel,
} from '../types';
import { SKILL_LABELS } from '../constants/skills';

export function computeTaskRecommendations(
  tasks: ParsedExamTask[],
  skillStats: SkillStat[]
): RecommendedTaskMatch[] {
  // Build a lookup map for skillStats (lowercase trimmed)
  const statsMap = new Map<string, SkillStat>();
  for (const s of skillStats) {
    statsMap.set(s.skill.toLowerCase().trim(), s);
  }

  const recommendations: RecommendedTaskMatch[] = tasks.map((task) => {
    // Find matching skills for this task
    let bestMatchTarget: {
      skillKey: string;
      skillLabel: string;
      tier: RecommendationTier;
      priorityScore: number;
      reason: string;
      studentSkillScore: number;
      studentObservations: number;
      studentConfidence: ConfidenceLevel;
    } = {
      skillKey: task.skills[0] || 'general',
      skillLabel: SKILL_LABELS[task.skills[0]] || task.skills[0] || 'Yleinen matemaattinen päättely',
      tier: 'blind_spot',
      priorityScore: 60,
      reason: '',
      studentSkillScore: 0,
      studentObservations: 0,
      studentConfidence: 'Low',
    };

    let highestNeedScore = -1;

    // Evaluate each skill tested by the task
    const testedSkills = task.skills.length > 0 ? task.skills : ['general'];

    for (const rawSkill of testedSkills) {
      const cleanKey = rawSkill.toLowerCase().trim();
      const stat = statsMap.get(cleanKey);
      const skillLabel = SKILL_LABELS[cleanKey] || rawSkill;

      let tier: RecommendationTier = 'blind_spot';
      let priorityScore = 70;
      let reason = '';
      const obs = stat ? stat.observations : 0;
      const perf = stat ? stat.averagePerformance : 0;
      const confidence = stat ? stat.confidence : 'Low';

      if (!stat || obs <= 1) {
        tier = 'blind_spot';
        // Priority 70 - 75
        priorityScore = 72 + (2 - Math.min(2, obs)) * 3;
        reason = `Diagnostinen katvealue: Sinulla on taidossa "${skillLabel}" vain ${obs} havaintoa. Tehtävän tekeminen varmistaa YO-kokeen vaatiman aihealuekattavuuden.`;
      } else if (perf < 65) {
        tier = 'critical_weakness';
        // Priority 85 - 100
        const deficit = Math.max(0, 65 - perf);
        priorityScore = 85 + Math.min(15, Math.round(deficit * 0.4));
        reason = `Tunnistettu heikkous: Keskiarvosi taidossa "${skillLabel}" on ${perf}% (${obs} havaintoa). Tämän tehtävän ratkaiseminen paikkaa suoraan pistevuotoa.`;
      } else if (perf < 85) {
        tier = 'refinement';
        // Priority 50 - 65
        priorityScore = 50 + Math.round((85 - perf) * 0.5);
        reason = `Vahvistettava taito: Olet suoriutunut taidossa "${skillLabel}" kohtalaisesti (${perf}%), tehtävä antaa hyvää harjoitusta täysien pisteiden varmistamiseen.`;
      } else {
        tier = 'mastered';
        // Priority 25 - 40
        priorityScore = 30;
        reason = `Hallittu taito: Sinulla on jo vankka osaaminen taidossa "${skillLabel}" (${perf}%). Tee tehtävä vain rutiinin ylläpitoon tai valitse priorisoidumpi tehtävä.`;
      }

      // If this skill represents a higher priority need, pick it as the primary justification
      if (priorityScore > highestNeedScore) {
        highestNeedScore = priorityScore;
        bestMatchTarget = {
          skillKey: cleanKey,
          skillLabel,
          tier,
          priorityScore,
          reason,
          studentSkillScore: perf,
          studentObservations: obs,
          studentConfidence: confidence,
        };
      }
    }

    // Small bonus for Section B high-value tasks (12p in math or 15-20p in physics)
    let adjustedScore = bestMatchTarget.priorityScore;
    if (task.section === 'B1' || task.section === 'B2') {
      adjustedScore = Math.min(100, adjustedScore + 3);
    }
    if (task.estimatedDifficulty === 'challenging' && bestMatchTarget.tier === 'critical_weakness') {
      adjustedScore = Math.min(100, adjustedScore + 2);
    }

    return {
      task,
      priorityScore: adjustedScore,
      tier: bestMatchTarget.tier,
      targetSkill: bestMatchTarget.skillKey,
      targetSkillLabel: bestMatchTarget.skillLabel,
      reason: bestMatchTarget.reason,
      studentSkillScore: bestMatchTarget.studentSkillScore,
      studentObservations: bestMatchTarget.studentObservations,
      studentConfidence: bestMatchTarget.studentConfidence,
    };
  });

  // Sort strictly by priority score descending
  recommendations.sort((a, b) => b.priorityScore - a.priorityScore);

  return recommendations;
}
