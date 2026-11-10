import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { activeProvider } from '../server/aiService';
import { LlmProvider, LlmRequest } from '../server/llm/types';
import { buildGradingSystemPrompt, buildRevisionSystemPrompt, splitPromptSections } from '../server/pipeline/prompts';
import { LONG_MATH_SYSTEM_INSTRUCTIONS } from '../server/gradingPrompts';
import {
  checkHasReference,
  generateHintLadder,
  gradeExam,
  gradeRevisionProblem,
  normalizeCatalogue,
  normalizeHintLadder,
  reviewMistakes,
} from '../server/pipeline/service';

const CASE = path.join(__dirname, '..', 'eval', 'cases', 'sample-math');
const upload = (name: string) => ({
  fieldname: name,
  originalname: name,
  mimetype: 'application/pdf',
  buffer: fs.readFileSync(path.join(CASE, name)),
});

let dataDir: string;
beforeAll(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yo-grader-pipeline-'));
  process.env.DATA_DIR = dataDir;
  process.env.FEEDBACK_LANGUAGE = 'en';
});
afterAll(() => {
  delete process.env.DATA_DIR;
  delete process.env.GRADING_RUNS;
  delete process.env.FEEDBACK_LANGUAGE;
  fs.rmSync(dataDir, { recursive: true, force: true });
});
beforeEach(() => {
  process.env.GRADING_RUNS = '2';
});

/** A model stand-in: page transcription returns a marker, other calls return the queued replies in order. */
function fakeLlm(replies: (string | ((r: LlmRequest) => string))[]) {
  const requests: LlmRequest[] = [];
  let next = 0;
  const llm: LlmProvider = {
    name: 'fake',
    model: 'fake-model',
    async generate(request) {
      requests.push(request);
      let text: string;
      if (request.label.startsWith('transcribe')) {
        text = `TRANSCRIPT<${request.label}>`;
      } else {
        const reply = replies[Math.min(next++, replies.length - 1)];
        text = typeof reply === 'function' ? reply(request) : reply;
      }
      return { text, finishReason: 'stop', model: 'fake-model', usage: { inputTokens: 100, cachedInputTokens: 0, outputTokens: 10, estimatedCostUsd: 0.01, calls: 1 } };
    },
  };
  return { llm, requests, gradingRequests: () => requests.filter((r) => !r.label.startsWith('transcribe')) };
}

const gradedTask = (taskId: string, awarded: number) => ({
  taskId,
  title: `Task ${taskId}`,
  attempted: true,
  skill: 'calculus',
  maxScore: 12,
  criteria: [{ description: 'Whole task', maxPoints: 12, awardedPoints: awarded }],
  adjustments: [],
  score: awarded,
  errors: awarded < 12 ? [{ category: 'error', pointsLost: 12 - awarded, description: 'lost' }] : [],
  summary: 's',
  confidence: 'high',
});
const grading = (scores: Record<string, number>) => JSON.stringify({ tasks: Object.entries(scores).map(([id, s]) => gradedTask(id, s)) });

const params = { subject: 'math' as const, year: 2025, season: 'autumn' as const, ytlFile: upload('hvp.pdf'), studentFile: upload('submission.pdf') };

describe('gradeExam (structured pipeline)', () => {
  it('reads both documents, grades twice, and computes totals in code', async () => {
    const { llm, requests, gradingRequests } = fakeLlm([grading({ '1': 10, '2': 7 }), grading({ '1': 10, '2': 8 })]);
    const stages: string[] = [];
    const exam = await gradeExam(llm, params, { onStage: (s) => stages.push(s) });

    expect(exam.tasks.map((t) => [t.taskId, t.score])).toEqual([['1', 10], ['2', 7]]);
    expect(exam.exam).toMatchObject({ subject: 'math', year: 2025, season: 'autumn', score: 17, maxScore: 120 });
    expect(exam.lowConfidence).toBe(false);
    expect(exam.grading).toMatchObject({ provider: 'fake', model: 'fake-model', runs: 2 });
    expect(exam.grading!.estimatedCostUsd).toBeCloseTo(0.06, 5); // 4 page reads + 2 grading calls
    expect(exam.rawReport).toContain('## Task 1');
    expect(stages.some((s) => s.includes('page 2 of 2'))).toBe(true);

    // The grading call carries the HVP text first, then the answer as text and as page images, and asks for JSON.
    const g = gradingRequests()[0];
    expect(g.json).toBe(true);
    const texts = g.parts.filter((p) => p.type === 'text').map((p: any) => p.text);
    expect(texts[0]).toContain('OFFICIAL ASSESSMENT CRITERIA');
    expect(texts[0]).toContain('TRANSCRIPT<transcribe hvp p1/2>');
    expect(texts[1]).toContain('TRANSCRIPT<transcribe student p2/2>');
    expect(g.parts.filter((p) => p.type === 'image')).toHaveLength(4);
    expect(requests.filter((r) => r.label.startsWith('transcribe'))).toHaveLength(4);
  });

  it('reuses stored transcripts on the next grading and flags disagreeing runs', async () => {
    const { llm, requests } = fakeLlm([grading({ '1': 4 }), grading({ '1': 11 })]);
    const exam = await gradeExam(llm, params);
    expect(requests.filter((r) => r.label.startsWith('transcribe'))).toHaveLength(0);
    expect(exam.tasks[0].needsReview).toBe(true);
    expect(exam.lowConfidence).toBe(true);
    expect(exam.lowConfidenceReason).toContain('task 1');
  });

  it('repeats a grading call once when the reply is unusable, then fails clearly', async () => {
    process.env.GRADING_RUNS = '1';
    const recovered = fakeLlm(['not json at all', grading({ '1': 12 })]);
    const exam = await gradeExam(recovered.llm, params);
    expect(exam.tasks[0].score).toBe(12);
    expect(recovered.gradingRequests()).toHaveLength(2);

    const broken = fakeLlm(['{"tasks": [{"taskId": "1"}]}']);
    await expect(gradeExam(broken.llm, params)).rejects.toThrow(/usable answer/);
    expect(broken.gradingRequests()).toHaveLength(2);
  });

  it('remembers the HVP of a graded exam for later revision and hints', async () => {
    process.env.GRADING_RUNS = '1';
    const { llm } = fakeLlm([grading({ '1': 12 })]);
    const exam = await gradeExam(llm, params);
    expect(checkHasReference(llm, { examId: exam.id }).hasReference).toBe(true);
    expect(checkHasReference(llm, { examKey: 'math_2025_autumn' }).hasReference).toBe(true);
    expect(checkHasReference(llm, { examKey: 'physics_2020_spring' }).hasReference).toBe(false);
  });
});

describe('revision grading', () => {
  const reply = JSON.stringify({
    subject: 'math',
    taskLabel: 'Task 7',
    confidence: 'medium',
    confidenceNotes: 'note',
    tasks: [
      {
        taskId: '7',
        maxScore: 12,
        score: 12,
        skills: [{ skill: 'todennäköisyys' }],
        criteriaChecklist: [
          { criterion: 'Complement', pointsAllocated: 5, pointsEarned: 5, feedback: 'ok' },
          { criterion: 'Result', pointsAllocated: 7, pointsEarned: 6, feedback: 'rounding' },
        ],
        whatIsCorrect: 'most',
        pointsLostExplanation: 'rounding',
        correctApproach: 'complement',
      },
    ],
  });

  it('uses the stored HVP and takes the score from the checklist, not from the stated total', async () => {
    const { llm, gradingRequests } = fakeLlm([reply]);
    const result = await gradeRevisionProblem(llm, { studentFile: upload('submission.pdf'), examKey: 'math_2025_autumn', taskNumberHint: '7', subject: 'math' });
    expect(result.totalScore).toBe(11);
    expect(result.maxScore).toBe(12);
    expect(result.confidence).toBe('Medium');
    expect(result.tasks[0].skills).toEqual([{ skill: 'probability', performance: 'adequate' }]);
    expect(result.tasks[0].criteriaChecklist!.map((c) => c.status)).toEqual(['passed', 'partial']);
    expect((gradingRequests()[0].parts[0] as any).text).toContain('TRANSCRIPT<transcribe hvp p1/2>');
  });

  it('applies whole-task deductions and caps on top of the checklist (regression: a 7 p cap was ignored)', async () => {
    const capped = JSON.stringify({
      subject: 'math',
      tasks: [
        {
          taskId: '2',
          maxScore: 12,
          score: 7,
          criteriaChecklist: [
            { criterion: 'Derivative and zeros', pointsAllocated: 5, pointsEarned: 5 },
            { criterion: 'Values', pointsAllocated: 4, pointsEarned: 2 },
            { criterion: 'Justification', pointsAllocated: 1, pointsEarned: 0 },
            { criterion: 'Answer', pointsAllocated: 2, pointsEarned: 2 },
          ],
          adjustments: [{ reason: 'At most 7 p without the endpoints', points: -2 }],
          whatIsCorrect: 'w',
          pointsLostExplanation: 'p',
          correctApproach: 'c',
        },
      ],
    });
    const { llm } = fakeLlm([capped]);
    const result = await gradeRevisionProblem(llm, { studentFile: upload('submission.pdf'), examKey: 'math_2025_autumn', taskNumberHint: '2', subject: 'math' });
    expect(result.totalScore).toBe(7);
    expect(result.tasks[0].adjustments).toEqual([{ reason: 'At most 7 p without the endpoints', points: -2 }]);
  });

  it('asks for the HVP when none is stored for the exam', async () => {
    const { llm } = fakeLlm([reply]);
    await expect(gradeRevisionProblem(llm, { studentFile: upload('submission.pdf'), examKey: 'physics_2019_spring' })).rejects.toThrow(/HVP/);
  });
});

describe('hint ladder', () => {
  const hint = {
    taskLabel: 'Task 2',
    tier1: { title: 'T1', concept: 'Extreme values', nudge: 'Think about closed intervals.' },
    tier2: { title: 'T2', isWorkCorrectSoFar: false, hasSlip: true, draftAnalysis: 'The endpoints are missing.' },
    tier3: { title: 'T3', guidingQuestion: 'Where can extremes occur?', thinkingFocus: 'Endpoints.' },
    tier4: { title: 'T4', nextStepAction: 'Compute f(-1).', nextStepFormula: '$$f(-1)$$', encouragement: 'Go on.' },
    fullSolution: { finalAnswer: '2 and -2', keyDerivation: 'Compare values.' },
  };

  it('returns the model tiers unchanged', async () => {
    const { llm } = fakeLlm([JSON.stringify(hint)]);
    const result = await generateHintLadder(llm, { examKey: 'math_2025_autumn', studentText: 'f(0)=2', taskLabel: 'Task 2', subject: 'math' });
    expect(result.tier2).toMatchObject({ isWorkCorrectSoFar: false, hasSlip: true, draftAnalysis: 'The endpoints are missing.' });
    expect(result.fullSolution?.finalAnswer).toBe('2 and -2');
  });

  it('rejects a reply with a missing tier instead of filling in generic text', () => {
    const { tier3, ...withoutTier3 } = hint;
    expect(() => normalizeHintLadder(withoutTier3, { subject: 'math' })).toThrow(/tier3/);
    expect(() => normalizeHintLadder({ ...hint, tier2: { draftAnalysis: 'ok' } }, { subject: 'math' })).toThrow(/correct/);
  });
});

describe('mistake review', () => {
  it('gives the model the HVP and the answer, and takes points lost from the stored grading', async () => {
    process.env.GRADING_RUNS = '1';
    const g = fakeLlm([grading({ '1': 10, '2': 7 })]);
    const exam = await gradeExam(g.llm, params);

    const reply = JSON.stringify({
      reviews: [
        { taskId: '2', studentMistake: 'm', correctSolution: 'c', underlyingSkill: 'u', conciseTakeaway: 't' },
        { taskId: '99', studentMistake: 'm', correctSolution: 'c', underlyingSkill: 'u', conciseTakeaway: 't' },
      ],
      actionPlan: {
        primaryLeak: { taskId: '2', pointsLost: 99, skill: 'calculus', briefDiagnosis: 'd' },
        tonightPhase: { timeLimitMinutes: 99, directives: ['a'] },
        tomorrowPhase: { timeLimitMinutes: 99, directives: ['b'] },
        examinationRule: 'rule',
      },
    });
    const r = fakeLlm([reply]);
    // Task data sent by the client is ignored apart from the ids.
    const result = await reviewMistakes(r.llm, exam, [{ taskId: '2', score: 0 } as any, { taskId: '1' }]);
    expect(result.reviews.map((x) => x.taskId)).toEqual(['2']);
    expect(result.actionPlan?.primaryLeak).toMatchObject({ taskId: '2', pointsLost: 5 });
    expect(result.actionPlan?.tonightPhase.timeLimitMinutes).toBe(10);
    const text = r.gradingRequests()[0].parts.map((p: any) => p.text).join('\n');
    expect(text).toContain('OFFICIAL ASSESSMENT CRITERIA');
    expect(text).toContain("CANDIDATE'S SUBMISSION");
    expect(text).toContain('"score": 7');
  });
});

describe('exam catalogue', () => {
  it('canonicalizes skills and fills safe defaults', () => {
    const c = normalizeCatalogue({ examSubject: 'math', examYear: 2024, examSeason: 'autumn', tasks: [{ taskId: 'Tehtävä 3', skills: ['derivaatta', 'nonsense'], maxPoints: 'x' }] });
    expect(c.tasks[0]).toMatchObject({ taskId: '3', skills: ['calculus'], maxPoints: 12, section: 'general' });
    expect(() => normalizeCatalogue({ tasks: [] })).toThrow();
  });
});

describe('prompts', () => {
  it('drops the sections for tools the model does not have and states the right structure', () => {
    const before2024 = buildGradingSystemPrompt('math', { year: 2023, season: 'spring' });
    expect(before2024).not.toMatch(/WEB SEARCH|RE-GRADING|ERROR LOG|Google Search|\{\{EXAM_STRUCTURE\}\}/);
    expect(before2024).toContain('tasks 5–9 (5 available, the candidate answers 3)');
    expect(before2024).toContain('IMPORTANT SCORING PRINCIPLES');
    expect(before2024).toContain('"criteria"');
    expect(buildGradingSystemPrompt('physics')).not.toContain('code execution');
    expect(buildRevisionSystemPrompt(undefined)).toContain('criteriaChecklist');
  });
  it('asks for Finnish feedback unless English is configured', () => {
    expect(buildGradingSystemPrompt('math')).toContain('in English');
    delete process.env.FEEDBACK_LANGUAGE;
    try {
      expect(buildGradingSystemPrompt('math')).toContain('in Finnish');
      expect(buildRevisionSystemPrompt('physics')).toContain('in Finnish');
    } finally {
      process.env.FEEDBACK_LANGUAGE = 'en';
    }
  });
  it('splits the legacy prompt into titled sections', () => {
    const { sections } = splitPromptSections(LONG_MATH_SYSTEM_INSTRUCTIONS);
    expect(sections.map((s) => s.title)).toContain('PRECISION AND ROUNDING');
    expect(sections.every((s) => s.body.length > 0)).toBe(true);
  });
});

describe('provider selection', () => {
  it('prefers DeepSeek when its key is set and falls back to Gemini otherwise', () => {
    expect(activeProvider({ DEEPSEEK_API_KEY: 'k', GEMINI_API_KEY: 'g' } as any)).toBe('deepseek');
    expect(activeProvider({ GEMINI_API_KEY: 'g' } as any)).toBe('gemini');
    expect(activeProvider({ DEEPSEEK_API_KEY: 'k', LLM_PROVIDER: 'gemini' } as any)).toBe('gemini');
    expect(() => activeProvider({ LLM_PROVIDER: 'openai' } as any)).toThrow(/Unknown LLM_PROVIDER/);
  });
});
