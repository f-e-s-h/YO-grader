import { Season, Subject } from '../types';

export interface ExamSession {
  year: number;
  season: Season;
}

export interface ExamSectionSpec {
  id: string;
  title: string;
  /** Inclusive task number range. */
  firstTask: number;
  lastTask: number;
  /** How many tasks count towards the score (the candidate's best ones). */
  answerCount: number;
  pointsPerTask: number;
  subtitle: string;
  toolPolicyBadge: string;
  /** Scored outside the open-answer grading (physics Part 1 multiple choice). */
  isAutoGraded?: boolean;
}

export interface ExamStructure {
  subject: Subject;
  sections: ExamSectionSpec[];
  maxScore: number;
}

const CAS_ALLOWED = 'Kaikki apuvälineet & CAS';

/**
 * Long mathematics from the autumn 2024 examination onwards.
 * Source: YTL, "Matematiikan ylioppilaskokeiden rakenteita muutetaan syksyn 2024 tutkinnosta alkaen".
 */
const MATH_FROM_AUTUMN_2024: ExamSectionSpec[] = [
  {
    id: 'math_a',
    title: 'A-osa',
    firstTask: 1,
    lastTask: 6,
    answerCount: 5,
    pointsPerTask: 12,
    subtitle: 'Ilman symbolisen laskennan ohjelmia',
    toolPolicyBadge: 'Ei CAS-laskentaa',
  },
  {
    id: 'math_b1',
    title: 'B1-osa',
    firstTask: 7,
    lastTask: 10,
    answerCount: 3,
    pointsPerTask: 12,
    subtitle: 'Kaikki ohjelmat käytössä',
    toolPolicyBadge: CAS_ALLOWED,
  },
  {
    id: 'math_b2',
    title: 'B2-osa',
    firstTask: 11,
    lastTask: 13,
    answerCount: 2,
    pointsPerTask: 12,
    subtitle: 'Vaativammat tehtävät (kaikki ohjelmat)',
    toolPolicyBadge: CAS_ALLOWED,
  },
];

/**
 * Long mathematics before autumn 2024: A 4 tasks (all answered), B1 5 tasks (answer 3),
 * B2 4 tasks (answer 3). The paper-era exams before 2019 used the same layout with
 * 6-point tasks; those are not modelled separately.
 */
const MATH_BEFORE_AUTUMN_2024: ExamSectionSpec[] = [
  {
    id: 'math_a',
    title: 'A-osa',
    firstTask: 1,
    lastTask: 4,
    answerCount: 4,
    pointsPerTask: 12,
    subtitle: 'Ilman symbolisen laskennan ohjelmia',
    toolPolicyBadge: 'Ei CAS-laskentaa',
  },
  {
    id: 'math_b1',
    title: 'B1-osa',
    firstTask: 5,
    lastTask: 9,
    answerCount: 3,
    pointsPerTask: 12,
    subtitle: 'Kaikki ohjelmat käytössä',
    toolPolicyBadge: CAS_ALLOWED,
  },
  {
    id: 'math_b2',
    title: 'B2-osa',
    firstTask: 10,
    lastTask: 13,
    answerCount: 3,
    pointsPerTask: 12,
    subtitle: 'Vaativammat tehtävät (kaikki ohjelmat)',
    toolPolicyBadge: CAS_ALLOWED,
  },
];

const PHYSICS: ExamSectionSpec[] = [
  {
    id: 'phys_osa1',
    title: 'OSA 1',
    firstTask: 1,
    lastTask: 1,
    answerCount: 1,
    pointsPerTask: 20,
    subtitle: 'Monivalinta ja peruskäsitteet',
    toolPolicyBadge: 'Automaattitarkistus (Abitti)',
    isAutoGraded: true,
  },
  {
    id: 'phys_osa2',
    title: 'OSA 2',
    firstTask: 2,
    lastTask: 8,
    answerCount: 4,
    pointsPerTask: 15,
    subtitle: 'Perustehtävät ja fysiikan mallinnus (15 p)',
    toolPolicyBadge: 'Kaikki apuvälineet',
  },
  {
    id: 'phys_osa3',
    title: 'OSA 3',
    firstTask: 9,
    lastTask: 11,
    answerCount: 2,
    pointsPerTask: 20,
    subtitle: 'Syventävät ja kokeelliset tehtävät (20 p)',
    toolPolicyBadge: 'Kaikki apuvälineet',
  },
];

function isFromAutumn2024(session?: ExamSession): boolean {
  // Without a known session, assume the current format.
  if (!session || !session.year) return true;
  return session.year > 2024 || (session.year === 2024 && session.season === 'autumn');
}

export function getExamStructure(subject: Subject, session?: ExamSession): ExamStructure {
  const sections =
    subject === 'physics' ? PHYSICS : isFromAutumn2024(session) ? MATH_FROM_AUTUMN_2024 : MATH_BEFORE_AUTUMN_2024;
  return {
    subject,
    sections,
    maxScore: sections.reduce((sum, s) => sum + s.answerCount * s.pointsPerTask, 0),
  };
}

export function taskCount(section: ExamSectionSpec): number {
  return section.lastTask - section.firstTask + 1;
}

export function taskRangeText(section: ExamSectionSpec): string {
  return section.firstTask === section.lastTask
    ? `Tehtävä ${section.firstTask}`
    : `Tehtävät ${section.firstTask}–${section.lastTask}`;
}

/** Extracts the main task number from ids such as "2.1", "10b" or "Task 5". */
export function getRootProblemNumber(taskId: string): number {
  const match = String(taskId ?? '').match(/\d+/);
  return match ? parseInt(match[0], 10) : 0;
}

/** Maximum points of a main task under the given structure, or undefined if the number is out of range. */
export function maxPointsForTask(structure: ExamStructure, taskId: string): number | undefined {
  const n = getRootProblemNumber(taskId);
  return structure.sections.find((s) => n >= s.firstTask && n <= s.lastTask)?.pointsPerTask;
}

/** Plain-language description of the structure for model prompts. */
export function describeExamStructure(subject: Subject, session?: ExamSession): string {
  const structure = getExamStructure(subject, session);
  const lines = structure.sections.map((s) => {
    const count = taskCount(s);
    const range = s.firstTask === s.lastTask ? `task ${s.firstTask}` : `tasks ${s.firstTask}–${s.lastTask}`;
    const choose = s.answerCount === count ? 'all answered' : `the candidate answers ${s.answerCount}`;
    const note = s.isAutoGraded ? ' Multiple choice, scored automatically by the exam system.' : '';
    return `- ${s.title}: ${range} (${count} available, ${choose}), ${s.pointsPerTask} points each.${note}`;
  });
  const total = structure.sections.reduce((sum, s) => sum + taskCount(s), 0);
  const answered = structure.sections.reduce((sum, s) => sum + s.answerCount, 0);
  const name = subject === 'math' ? 'Long Mathematics (MAA)' : 'Physics (FY)';
  return [
    `${name}: ${total} tasks in the exam, ${answered} count towards the score. Maximum ${structure.maxScore} points.`,
    ...lines,
    'A task may be split into subtasks, but the subtask points always add up to the task total given above.',
  ].join('\n');
}
