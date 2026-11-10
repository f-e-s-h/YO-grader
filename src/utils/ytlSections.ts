import { ExamTask, Subject } from '../types';

export interface YtlSectionGroup {
  id: string;
  title: string;
  rangeText: string;
  subtitle: string;
  toolPolicyBadge: string;
  taskQuotaText: string;
  allowedAnswerCount: number;
  totalAvailableTasks: number;
  pointsPerTask: number;
  isAutoGraded?: boolean;
  tasks: ExamTask[];
  attemptedProblemsCount: number;
  earnedScore: number;
  maxScore: number;
  percentage: number;
  surplusNotice?: string;
}

/**
 * Deterministically maps any task ID to its official YTL section partition (0% error rate).
 *
 * Rules:
 * Long Math (MAA):
 * - A-osa: Tasks 1–6 (6 tasks total, answer 5, 12p each, max 60p)
 * - B1-osa: Tasks 7–10 (4 tasks total, answer 3, 12p each, max 36p)
 * - B2-osa: Tasks 11–13 (3 tasks total, answer 2, 12p each, max 24p)
 *
 * Physics (FY):
 * - OSA 1: Task 1 (Auto-graded multiple choice & basic concepts, 20p)
 * - OSA 2: Tasks 2–8 (7 tasks total, answer 4, 15p each, max 60p)
 * - OSA 3: Tasks 9–11 (3 tasks total, answer 2, 20p each, max 40p)
 */
export function resolveYtlSectionKey(subject: Subject, taskId: string): string {
  const match = taskId.match(/\d+/);
  const taskNumber = match ? parseInt(match[0], 10) : 0;

  if (subject === 'math') {
    if (taskNumber >= 1 && taskNumber <= 6) return 'math_a';
    if (taskNumber >= 7 && taskNumber <= 10) return 'math_b1';
    if (taskNumber >= 11) return 'math_b2';
    return 'math_a';
  } else {
    // Physics
    if (taskNumber === 1) return 'phys_osa1';
    if (taskNumber >= 2 && taskNumber <= 8) return 'phys_osa2';
    if (taskNumber >= 9) return 'phys_osa3';
    return 'phys_osa2';
  }
}

/**
 * Extracts the primary problem number from task IDs (e.g. "2.1" -> 2, "10b" -> 10, "5" -> 5).
 */
export function getRootProblemNumber(taskId: string): number {
  const match = taskId.match(/\d+/);
  return match ? parseInt(match[0], 10) : 0;
}

/**
 * Groups tasks into the official Finnish Matriculation Examination partitions.
 * Calculates scores according to the strict YTL selection quotas:
 *
 * Pitkä matematiikka (13 tehtävää, vastataan 10):
 * - A-osa (Tehtävät 1–6): Vastataan 5 tehtävään (5 × 12 = 60 p)
 * - B1-osa (Tehtävät 7–10): Valitaan ja vastataan 3 tehtävään (3 × 12 = 36 p)
 * - B2-osa (Tehtävät 11–13): Valitaan ja vastataan 2 tehtävään (2 × 12 = 24 p)
 * Yhteensä: 10 tehtävää, 120 p.
 *
 * Fysiikka (11 tehtävää, vastataan 7):
 * - OSA 1 (Tehtävä 1): Monivalinta & peruskäsitteet (Abitti-automaattitarkistus, 20 p)
 * - OSA 2 (Tehtävät 2–8): 7 tehtävää, vastataan 4 tehtävään (jokainen 15 p, 4 × 15 = 60 p)
 * - OSA 3 (Tehtävät 9–11): 3 tehtävää, vastataan 2 tehtävään (jokainen 20 p, 2 × 20 = 40 p)
 * Yhteensä: 7 tehtävää, 120 p.
 */
export function groupTasksByYtlSections(
  subject: Subject,
  tasks: ExamTask[],
  autoGradedPoints?: { score: number; maxScore: number }
): YtlSectionGroup[] {
  // Sort tasks numerically within sections
  const sortFn = (a: ExamTask, b: ExamTask) => {
    const aN = parseFloat(a.taskId.replace(/[^0-9.]/g, '')) || 0;
    const bN = parseFloat(b.taskId.replace(/[^0-9.]/g, '')) || 0;
    return aN - bN;
  };

  if (subject === 'math') {
    const aTasks: ExamTask[] = [];
    const b1Tasks: ExamTask[] = [];
    const b2Tasks: ExamTask[] = [];

    for (const task of tasks) {
      const key = resolveYtlSectionKey('math', task.taskId);
      if (key === 'math_a') aTasks.push(task);
      else if (key === 'math_b1') b1Tasks.push(task);
      else b2Tasks.push(task);
    }

    aTasks.sort(sortFn);
    b1Tasks.sort(sortFn);
    b2Tasks.sort(sortFn);

    const calcMathSection = (
      id: string,
      title: string,
      rangeText: string,
      subtitle: string,
      toolPolicyBadge: string,
      taskQuotaText: string,
      groupTasks: ExamTask[],
      allowedCount: number,
      totalCount: number
    ): YtlSectionGroup => {
      // Group subtasks by root problem number (e.g. 1a, 1b -> Problem 1)
      const problemMap = new Map<number, { score: number; maxScore: number }>();
      for (const t of groupTasks) {
        const root = getRootProblemNumber(t.taskId);
        const curr = problemMap.get(root) || { score: 0, maxScore: 0 };
        curr.score += t.score || 0;
        curr.maxScore += t.maxScore || 12;
        problemMap.set(root, curr);
      }

      // Cap each main problem at 12p
      const problemScores: number[] = [];
      problemMap.forEach((val) => {
        problemScores.push(Math.min(12, val.score));
      });

      // Sort problem scores descending to take the best allowedCount problems per YTL rule
      problemScores.sort((a, b) => b - a);
      const topScores = problemScores.slice(0, allowedCount);
      const earned = topScores.reduce((sum, s) => sum + s, 0);

      const sectionMax = allowedCount * 12;
      const pct = sectionMax > 0 ? Math.round((earned / sectionMax) * 100) : 0;
      const attemptedProblemsCount = problemMap.size;

      let surplusNotice: string | undefined;
      if (attemptedProblemsCount > allowedCount) {
        surplusNotice = `Vastattu ${attemptedProblemsCount} tehtävään (kiintiö: ${allowedCount}). YTL-sääntöjen mukaisesti pisteisiin huomioidaan parhaat ${allowedCount} tehtävää.`;
      }

      return {
        id,
        title,
        rangeText,
        subtitle,
        toolPolicyBadge,
        taskQuotaText,
        allowedAnswerCount: allowedCount,
        totalAvailableTasks: totalCount,
        pointsPerTask: 12,
        tasks: groupTasks,
        attemptedProblemsCount,
        earnedScore: earned,
        maxScore: sectionMax,
        percentage: pct,
        surplusNotice,
      };
    };

    return [
      calcMathSection(
        'math_a',
        'A-osa',
        'Tehtävät 1–6',
        'Ilman symbolisen laskennan ohjelmia',
        'Ei CAS-laskentaa',
        'Sisältää 6 tehtävää, joista vastataan 5 tehtävään (5 × 12 = 60 p)',
        aTasks,
        5,
        6
      ),
      calcMathSection(
        'math_b1',
        'B1-osa',
        'Tehtävät 7–10',
        'Kaikki ohjelmat käytössä',
        'Kaikki apuvälineet & CAS',
        'Sisältää 4 tehtävää, joista valitaan ja vastataan 3 tehtävään (3 × 12 = 36 p)',
        b1Tasks,
        3,
        4
      ),
      calcMathSection(
        'math_b2',
        'B2-osa',
        'Tehtävät 11–13',
        'Vaativammat tehtävät (kaikki ohjelmat)',
        'Kaikki apuvälineet & CAS',
        'Sisältää 3 tehtävää, joista valitaan ja vastataan 2 tehtävään (2 × 12 = 24 p)',
        b2Tasks,
        2,
        3
      ),
    ];
  } else {
    // Physics
    const osa1Tasks: ExamTask[] = [];
    const osa2Tasks: ExamTask[] = [];
    const osa3Tasks: ExamTask[] = [];

    for (const task of tasks) {
      const key = resolveYtlSectionKey('physics', task.taskId);
      if (key === 'phys_osa1') osa1Tasks.push(task);
      else if (key === 'phys_osa2') osa2Tasks.push(task);
      else osa3Tasks.push(task);
    }

    osa1Tasks.sort(sortFn);
    osa2Tasks.sort(sortFn);
    osa3Tasks.sort(sortFn);

    // OSA 1: Auto-graded / Pre-graded (Abitti monivalinta & peruskäsitteet)
    const osa1Score =
      autoGradedPoints?.score ??
      (osa1Tasks.length > 0 ? osa1Tasks.reduce((s, t) => s + t.score, 0) : 0);
    const osa1Max = autoGradedPoints?.maxScore ?? 20;
    const osa1Pct = osa1Max > 0 ? Math.round((osa1Score / osa1Max) * 100) : 0;

    const osa1Group: YtlSectionGroup = {
      id: 'phys_osa1',
      title: 'OSA 1',
      rangeText: 'Tehtävä 1',
      subtitle: 'Monivalinta ja peruskäsitteet',
      toolPolicyBadge: 'Automaattitarkistus (Abitti)',
      taskQuotaText: 'Pakollinen monivalinta- ja peruskäsiteosio (20 p)',
      allowedAnswerCount: 1,
      totalAvailableTasks: 1,
      pointsPerTask: 20,
      isAutoGraded: true,
      tasks: osa1Tasks,
      attemptedProblemsCount: osa1Score > 0 ? 1 : 0,
      earnedScore: osa1Score,
      maxScore: osa1Max,
      percentage: osa1Pct,
    };

    // Helper for Physics OSA 2 (15p tasks) and OSA 3 (20p tasks)
    const calcPhysSection = (
      id: string,
      title: string,
      rangeText: string,
      subtitle: string,
      taskQuotaText: string,
      groupTasks: ExamTask[],
      allowedCount: number,
      totalCount: number,
      pointsPerTask: number
    ): YtlSectionGroup => {
      // Group subtasks by root problem number (e.g. 2.1, 2.2 -> Task 2)
      const problemMap = new Map<number, { score: number; maxScore: number }>();
      for (const t of groupTasks) {
        const root = getRootProblemNumber(t.taskId);
        const curr = problemMap.get(root) || { score: 0, maxScore: 0 };
        curr.score += t.score || 0;
        curr.maxScore += t.maxScore || pointsPerTask;
        problemMap.set(root, curr);
      }

      // Cap each main problem at pointsPerTask (15p in OSA 2, 20p in OSA 3)
      const problemScores: number[] = [];
      problemMap.forEach((val) => {
        problemScores.push(Math.min(pointsPerTask, val.score));
      });

      // Sort descending and take top allowedCount problems
      problemScores.sort((a, b) => b - a);
      const topScores = problemScores.slice(0, allowedCount);
      const earned = topScores.reduce((sum, s) => sum + s, 0);

      const sectionMax = allowedCount * pointsPerTask;
      const pct = sectionMax > 0 ? Math.round((earned / sectionMax) * 100) : 0;
      const attemptedProblemsCount = problemMap.size;

      let surplusNotice: string | undefined;
      if (attemptedProblemsCount > allowedCount) {
        surplusNotice = `Vastattu ${attemptedProblemsCount} tehtävään (kiintiö: ${allowedCount}). YTL-sääntöjen mukaisesti pisteisiin huomioidaan parhaat ${allowedCount} tehtävää (${allowedCount} × ${pointsPerTask} = ${sectionMax} p).`;
      }

      // Normalize task display: if task has no subtasks, ensure maxScore matches section standard
      const normalizedTasks = groupTasks.map((t) => {
        const hasDot = t.taskId.includes('.');
        if (!hasDot && (!t.maxScore || t.maxScore === 12)) {
          return { ...t, maxScore: pointsPerTask };
        }
        return t;
      });

      return {
        id,
        title,
        rangeText,
        subtitle,
        toolPolicyBadge: 'Kaikki apuvälineet',
        taskQuotaText,
        allowedAnswerCount: allowedCount,
        totalAvailableTasks: totalCount,
        pointsPerTask,
        tasks: normalizedTasks,
        attemptedProblemsCount,
        earnedScore: earned,
        maxScore: sectionMax,
        percentage: pct,
        surplusNotice,
      };
    };

    return [
      osa1Group,
      calcPhysSection(
        'phys_osa2',
        'OSA 2',
        'Tehtävät 2–8',
        'Perustehtävät ja fysiikan mallinnus (15 p)',
        'Sisältää 7 tehtävää, joista vastataan 4 tehtävään (4 × 15 = 60 p)',
        osa2Tasks,
        4,
        7,
        15
      ),
      calcPhysSection(
        'phys_osa3',
        'OSA 3',
        'Tehtävät 9–11',
        'Syventävät ja kokeelliset tehtävät (20 p)',
        'Sisältää 3 tehtävää, joista vastataan 2 tehtävään (2 × 20 = 40 p)',
        osa3Tasks,
        2,
        3,
        20
      ),
    ];
  }
}

