import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { getTypedAnswerSystemPrompt, buildTypedAnswerUserPrompt, MathLevel, FeedbackLanguage } from './gradingPrompts';
import { TaskSkill, RevisionGradingResult, Subject } from '../src/types';
import { canonicalizeSkill, inferTaskSkill, performanceFromScore } from '../src/utils/skillMapping';

/** Models tried in order: when one is unavailable, grading falls back to the next. */
const GRADING_MODEL_CASCADE = ['gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash'] as const;

/** Price per 1,000,000 tokens, the same for every model in the cascade. Thinking tokens bill as output. */
const PRICE_PER_MILLION_TOKENS = { input: 0.75, output: 3.75 };

interface UsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
}

/** Logs one request's token use and estimated cost to the server console. */
function logGeminiUsage(model: string, usage: UsageMetadata | undefined): void {
  const input = usage?.promptTokenCount ?? 0;
  const output = (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0);
  const cost = (input * PRICE_PER_MILLION_TOKENS.input + output * PRICE_PER_MILLION_TOKENS.output) / 1_000_000;
  console.log(
    `[Gemini usage] ${model}: ${input.toLocaleString('en-US')} input + ${output.toLocaleString('en-US')} output tokens, about $${cost.toFixed(4)}`
  );
}

let aiClient: GoogleGenAI | null = null;

function getGenAI(): GoogleGenAI {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY is not configured in the environment.');
    }
    aiClient = new GoogleGenAI({ apiKey });
  }
  return aiClient;
}

/**
 * Friendly error message formatter for API and runtime errors
 */
export function formatFriendlyErrorMessage(err: any): string {
  const rawMsg = err?.message || String(err || '');
  if (rawMsg.includes('503') || rawMsg.includes('UNAVAILABLE') || rawMsg.includes('high demand')) {
    return 'The AI service is currently experiencing high demand (503). Automatic retries and model cascading were attempted. Please try again in a few moments.';
  }
  if (rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED')) {
    return 'The AI rate limit was reached. Please wait a few moments before trying again.';
  }
  if (rawMsg.includes('GEMINI_API_KEY')) {
    return 'Gemini API key is missing or invalid in the environment settings.';
  }
  try {
    const jsonCandidate = rawMsg.slice(rawMsg.indexOf('{'));
    const parsed = JSON.parse(jsonCandidate);
    if (parsed?.error?.message) {
      return parsed.error.message;
    }
  } catch {
    // Ignore
  }
  return rawMsg;
}

/**
 * Executes a Gemini API call with exponential backoff on transient errors (503 High Demand / 429 Rate Limit)
 */
export async function callWithRetry<T>(
  operation: (attempt: number) => Promise<T>,
  maxRetries = 3,
  baseDelayMs = 2000,
  contextName = 'Gemini API'
): Promise<T> {
  let lastError: any = null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await operation(attempt);
    } catch (err: any) {
      lastError = err;
      const errMsg = String(err?.message || err || '');
      const errStatus = err?.status || err?.code;
      const is503 =
        errStatus === 503 ||
        errMsg.includes('503') ||
        errMsg.includes('UNAVAILABLE') ||
        errMsg.includes('high demand');
      const is429 =
        errStatus === 429 ||
        errMsg.includes('429') ||
        errMsg.includes('RESOURCE_EXHAUSTED');

      if ((is503 || is429) && attempt < maxRetries) {
        const delay = baseDelayMs * Math.pow(2, attempt - 1) + Math.random() * 800;
        console.warn(
          `[${contextName}] ${is503 ? '503 High Demand (UNAVAILABLE)' : '429 Rate Limit'}. Retrying attempt ${attempt + 1}/${maxRetries} in ${Math.round(delay)}ms...`
        );
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

/**
 * Parses the model's JSON reply, tolerating code fences, text around the JSON and a truncated end.
 */
export function robustJsonParse<T>(rawText: string): T {
  let cleaned = rawText.trim();

  // Strip markdown code fences if present
  if (cleaned.startsWith('```json')) {
    cleaned = cleaned.slice(7);
  } else if (cleaned.startsWith('```')) {
    cleaned = cleaned.slice(3);
  }
  if (cleaned.endsWith('```')) {
    cleaned = cleaned.slice(0, -3);
  }
  cleaned = cleaned.trim();

  // Try direct parse first
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // Attempt to locate outermost { ... } or [ ... ]
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    const firstBracket = cleaned.indexOf('[');
    const lastBracket = cleaned.lastIndexOf(']');

    let candidate = '';
    if (firstBrace !== -1 && lastBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
      candidate = cleaned.slice(firstBrace, lastBrace + 1);
    } else if (firstBracket !== -1 && lastBracket !== -1) {
      candidate = cleaned.slice(firstBracket, lastBracket + 1);
    }

    if (candidate) {
      try {
        return JSON.parse(candidate) as T;
      } catch {
        const sanitized = candidate
          .replace(/,\s*([}\]])/g, '$1')
          .replace(/[\u0000-\u001F]+/g, (match) => (match === '\n' || match === '\r' || match === '\t' ? match : ''));
        try {
          return JSON.parse(sanitized) as T;
        } catch {
          try {
            const repaired = repairTruncatedJson(candidate);
            return JSON.parse(repaired) as T;
          } catch {
            // fall through
          }
        }
      }
    }

    try {
      const repaired = repairTruncatedJson(cleaned);
      return JSON.parse(repaired) as T;
    } catch {
      throw new Error('Unable to extract valid JSON from the model response.');
    }
  }
}

function repairTruncatedJson(str: string): string {
  const firstBrace = str.indexOf('{');
  const firstBracket = str.indexOf('[');
  let startIndex = -1;
  if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
    startIndex = firstBrace;
  } else if (firstBracket !== -1) {
    startIndex = firstBracket;
  }
  if (startIndex === -1) return str;

  const input = str.slice(startIndex);
  let inString = false;
  let isEscaped = false;
  const stack: string[] = [];

  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (isEscaped) {
      isEscaped = false;
      continue;
    }
    if (char === '\\') {
      isEscaped = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;

    if (char === '{') stack.push('}');
    else if (char === '[') stack.push(']');
    else if (char === '}' || char === ']') {
      if (stack.length > 0 && stack[stack.length - 1] === char) {
        stack.pop();
      }
    }
  }

  let repaired = input;
  if (inString) {
    repaired += '"';
  }
  // Remove dangling commas or trailing incomplete key / colon
  repaired = repaired
    .replace(/,\s*$/, '')
    .replace(/:\s*"?[^"\\{\\}\\[\\]]*"?$/, ': null')
    .replace(/,\s*([}\]])/g, '$1');

  while (stack.length > 0) {
    repaired += stack.pop();
  }
  return repaired;
}

export interface TypedAnswerImage {
  mimeType: string;
  dataBase64: string;
}

export interface GradeTypedAnswerParams {
  subject: Subject;
  mathLevel?: MathLevel;
  language?: FeedbackLanguage;
  source?: 'valkolakki';
  examKey?: string;
  examTitle?: string;
  questionId: string;
  questionText: string;
  maxScore?: number;
  answerText: string;
  answerImages?: TypedAnswerImage[];
  hvpText: string;
  hvpVersion?: string;
}

const SKILL_PERFORMANCES: readonly TaskSkill['performance'][] = ['strong', 'adequate', 'weak'];

/**
 * Turns the model's JSON for one graded answer into a RevisionGradingResult: the task id is the
 * exam's task number, the score is clamped to the known maximum, skills are canonicalized (or
 * inferred from the feedback when the model tagged none) and missing text gets a default.
 */
function toGradingResult(parsed: any, params: GradeTypedAnswerParams, responseText: string): RevisionGradingResult {
  const t = (Array.isArray(parsed.tasks) ? parsed.tasks[0] : parsed) || {};
  const maxScore = params.maxScore || Number(t.maxScore) || 12;
  const rawScore = Number(t.score);
  const score = Math.min(maxScore, Math.max(0, Number.isFinite(rawScore) ? rawScore : 0));
  const performance = performanceFromScore(score, maxScore);

  const skills: TaskSkill[] = [];
  for (const sk of Array.isArray(t.skills) ? t.skills : []) {
    const skill = canonicalizeSkill(typeof sk === 'string' ? sk : sk?.skill, params.subject);
    if (skill && !skills.some((s) => s.skill === skill)) {
      skills.push({ skill, performance: SKILL_PERFORMANCES.includes(sk?.performance) ? sk.performance : performance });
    }
  }
  if (skills.length === 0) skills.push({ skill: inferTaskSkill(t, params.subject), performance });

  const fullPoints = score === maxScore;
  return {
    id: 'rev_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
    createdAt: new Date().toISOString(),
    subject: params.subject,
    source: params.source,
    examKey: params.examKey,
    examTitle: params.examTitle,
    hvpVersion: params.hvpVersion,
    taskLabel: params.examTitle ? `${params.examTitle} · ${params.questionId}` : parsed.taskLabel || params.questionId,
    totalScore: score,
    maxScore,
    tasks: [
      {
        taskId: params.questionId,
        taskTitle: t.taskTitle || undefined,
        score,
        maxScore,
        status: score > 0 ? 'completed' : 'incomplete',
        skills,
        criteriaChecklist: Array.isArray(t.criteriaChecklist) ? t.criteriaChecklist : undefined,
        whatIsCorrect: String(t.whatIsCorrect || 'Steps and calculations verified against HVP.'),
        pointsLostExplanation: String(
          t.pointsLostExplanation || (fullPoints ? 'None. All criteria fulfilled.' : 'Deductions per YTL marking guide.')
        ),
        errorClassification: t.errorClassification || (fullPoints ? 'None' : 'reasoning_error'),
        correctApproach: String(t.correctApproach || ''),
        alternativePaths: t.alternativePaths ? String(t.alternativePaths) : undefined,
      },
    ],
    rawReport: responseText,
    confidence: parsed.confidence === 'Low' ? 'Low' : parsed.confidence === 'Medium' ? 'Medium' : 'High',
    confidenceNotes: parsed.confidenceNotes,
  };
}

/**
 * Grades ONE answer typed in a browser exam (e.g. Valkolakki.com) against that task's HVP text.
 * Input is plain text (equations as $LaTeX$) plus pasted screenshots, so the request is small.
 */
export async function gradeTypedAnswer(params: GradeTypedAnswerParams): Promise<RevisionGradingResult> {
  const ai = getGenAI();
  const images = params.answerImages || [];
  const systemInstruction = getTypedAnswerSystemPrompt(params.subject, params.mathLevel, params.language || 'fi');
  const userPrompt = buildTypedAnswerUserPrompt({
    questionId: params.questionId,
    questionText: params.questionText,
    maxScore: params.maxScore,
    answerText: params.answerText,
    imageCount: images.length,
    hvpText: params.hvpText,
    hvpVersion: params.hvpVersion,
    examTitle: params.examTitle,
  });

  const contents: any[] = [
    { text: userPrompt },
    ...images.map((img) => ({
      inlineData: { data: img.dataBase64, mimeType: img.mimeType },
      mediaResolution: { level: 'MEDIA_RESOLUTION_HIGH' },
    })),
  ];

  let lastError: unknown;
  for (const model of GRADING_MODEL_CASCADE) {
    try {
      console.log(`[gradeTypedAnswer] ${params.subject} ${params.questionId}: grading with ${model}...`);
      const response = await callWithRetry(
        () =>
          ai.models.generateContent({
            model,
            contents,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
              responseMimeType: 'application/json',
              maxOutputTokens: 8192,
              temperature: 0.1,
            },
          }),
        2,
        2500,
        `gradeTypedAnswer (${model})`
      );
      logGeminiUsage(model, response.usageMetadata);

      const responseText = response?.text || '';
      if (!responseText) throw new Error(`Model ${model} returned an empty response.`);

      const parsed = robustJsonParse<any>(responseText);
      if (!parsed || typeof parsed !== 'object') {
        throw new Error(`Model ${model} output was not valid structured JSON.`);
      }
      return toGradingResult(parsed, params, responseText);
    } catch (err: any) {
      lastError = err;
      console.warn(`[gradeTypedAnswer] Model ${model} failed, cascading to next tier...`, err?.message || err);
    }
  }
  throw lastError;
}
