import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { getTypedAnswerSystemPrompt, buildTypedAnswerUserPrompt, MathLevel, FeedbackLanguage } from './gradingPrompts';
import { TaskSkill, RevisionGradingResult, GradedRevisionTask, Subject } from '../src/types';
import { canonicalizeSkill, inferSkillFromText } from '../src/utils/skillMapping';

let aiClient: GoogleGenAI | null = null;

export interface ModelPricing {
  inputPerMillion: number;
  cachedInputPerMillion: number;
  outputPerMillion: number;
}

/**
 * Current Gemini API pricing applicable to the project (per 1,000,000 tokens).
 * Cached input rate reflects the per-request token rate for cached content reads ($0.00).
 */
export const MODEL_PRICING: Record<string, ModelPricing> = {
  'gemini-3.8-flash': {
    inputPerMillion: 0.75,
    cachedInputPerMillion: 0.0,
    outputPerMillion: 3.75,
  },
  'gemini-3.7-flash': {
    inputPerMillion: 0.75,
    cachedInputPerMillion: 0.0,
    outputPerMillion: 3.75,
  },
  'gemini-3.6-flash': {
    inputPerMillion: 0.75,
    cachedInputPerMillion: 0.0,
    outputPerMillion: 3.75,
  },
  'gemini-3.5-flash': {
    inputPerMillion: 0.75,
    cachedInputPerMillion: 0.0,
    outputPerMillion: 3.75,
  },
  'gemini-2.5-flash': {
    inputPerMillion: 0.30,
    cachedInputPerMillion: 0.0,
    outputPerMillion: 2.50,
  },
  'gemini-3.1-flash-lite': {
    inputPerMillion: 0.25,
    cachedInputPerMillion: 0.0,
    outputPerMillion: 1.25,
  },
  'gemini-3.1-pro-preview': {
    inputPerMillion: 2.00,
    cachedInputPerMillion: 0.0,
    outputPerMillion: 12.00,
  },
};

export function getModelPricing(modelName: string): ModelPricing {
  const cleanName = (modelName || '').replace(/^models\//, '').trim();
  if (MODEL_PRICING[cleanName]) {
    return MODEL_PRICING[cleanName];
  }
  if (cleanName.includes('2.5-flash')) {
    return MODEL_PRICING['gemini-2.5-flash'];
  }
  if (cleanName.includes('pro')) {
    return MODEL_PRICING['gemini-3.1-pro-preview'];
  }
  if (cleanName.includes('flash-lite')) {
    return MODEL_PRICING['gemini-3.1-flash-lite'];
  }
  // Default to Gemini 3 Flash series pricing
  return {
    inputPerMillion: 0.75,
    cachedInputPerMillion: 0.0,
    outputPerMillion: 3.75,
  };
}

function formatTokenCount(count: any): string {
  if (typeof count === 'number' && !isNaN(count)) {
    return count.toLocaleString('en-US');
  }
  return 'N/A';
}

function formatCost(cost: number | null | undefined): string {
  if (typeof cost === 'number' && !isNaN(cost)) {
    return `$${cost.toFixed(5)}`;
  }
  return 'N/A';
}

function getFormattedTimestamp(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = date.getFullYear();
  const mm = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const hh = pad(date.getHours());
  const min = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}`;
}

/**
 * Logs Gemini API usage metadata and calculated cost breakdown to the console.
 * Strictly non-blocking and safe against missing/partial metadata fields.
 */
export function logGeminiUsage(model: string, usageMetadata: any): void {
  try {
    const timestamp = getFormattedTimestamp();
    const pricing = getModelPricing(model);

    const promptTokens =
      typeof usageMetadata?.promptTokenCount === 'number'
        ? usageMetadata.promptTokenCount
        : typeof usageMetadata?.inputTokenCount === 'number'
        ? usageMetadata.inputTokenCount
        : null;

    const cachedTokens =
      typeof usageMetadata?.cachedContentTokenCount === 'number'
        ? usageMetadata.cachedContentTokenCount
        : typeof usageMetadata?.cachedTokensCount === 'number'
        ? usageMetadata.cachedTokensCount
        : typeof usageMetadata?.cachedInputTokenCount === 'number'
        ? usageMetadata.cachedInputTokenCount
        : null;

    const candidatesTokens =
      typeof usageMetadata?.candidatesTokenCount === 'number'
        ? usageMetadata.candidatesTokenCount
        : typeof usageMetadata?.outputTokenCount === 'number'
        ? usageMetadata.outputTokenCount
        : null;

    const totalTokens =
      typeof usageMetadata?.totalTokenCount === 'number'
        ? usageMetadata.totalTokenCount
        : null;

    const roundTo5 = (val: number) => Math.round(val * 100000) / 100000;

    let inputCost: number | null = null;
    let cachedCost: number | null = null;
    let outputCost: number | null = null;
    let totalCost: number | null = null;

    if (promptTokens !== null) {
      if (cachedTokens !== null) {
        const nonCachedTokens = Math.max(0, promptTokens - cachedTokens);
        inputCost = roundTo5((nonCachedTokens / 1_000_000) * pricing.inputPerMillion);
        cachedCost = roundTo5((cachedTokens / 1_000_000) * pricing.cachedInputPerMillion);
      } else {
        inputCost = roundTo5((promptTokens / 1_000_000) * pricing.inputPerMillion);
      }
    } else if (cachedTokens !== null) {
      cachedCost = roundTo5((cachedTokens / 1_000_000) * pricing.cachedInputPerMillion);
    }

    if (candidatesTokens !== null) {
      outputCost = roundTo5((candidatesTokens / 1_000_000) * pricing.outputPerMillion);
    }

    if (inputCost !== null || cachedCost !== null || outputCost !== null) {
      totalCost = roundTo5((inputCost ?? 0) + (cachedCost ?? 0) + (outputCost ?? 0));
    }

    console.log(
      `===== GEMINI USAGE =====\n` +
      `Timestamp: ${timestamp}\n` +
      `Model: ${model || 'N/A'}\n` +
      `Input tokens: ${formatTokenCount(promptTokens)}\n` +
      `Cached input tokens: ${formatTokenCount(cachedTokens)}\n` +
      `Output tokens: ${formatTokenCount(candidatesTokens)}\n` +
      `Total tokens: ${formatTokenCount(totalTokens)}\n` +
      `Estimated input cost: ${formatCost(inputCost)}\n` +
      `Estimated cached input cost: ${formatCost(cachedCost)}\n` +
      `Estimated output cost: ${formatCost(outputCost)}\n` +
      `Estimated total cost: ${formatCost(totalCost)}\n` +
      `========================`
    );
  } catch (err) {
    console.error('[logGeminiUsage] Failed to log usage metadata:', err);
  }
}

function getGenAI(): GoogleGenAI {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY is not configured in the environment.');
    }
    const client = new GoogleGenAI({ apiKey });
    const originalGenerateContent = client.models.generateContent.bind(client.models);

    (client.models as any).generateContent = async (params: any) => {
      try {
        const response = await originalGenerateContent(params);
        logGeminiUsage(params?.model, response?.usageMetadata || {});
        return response;
      } catch (err: any) {
        const errorUsage =
          err?.usageMetadata ||
          err?.response?.usageMetadata ||
          err?.error?.usageMetadata;
        if (errorUsage) {
          logGeminiUsage(params?.model, errorUsage);
        }
        throw err;
      }
    };

    aiClient = client;
  }
  return aiClient;
}

/**
 * Model cascade for problem revision pipeline: completely skips gemini-3.8-flash
 */
export const REVISION_MODEL_CASCADE = [
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
] as const;

/**
 * Friendly error message formatter for API and runtime errors
 */
export function formatFriendlyErrorMessage(err: any): string {
  const rawMsg = err?.message || String(err || '');
  if (rawMsg.includes('all cascading models')) {
    return 'The AI service was unavailable across all model tiers (gemini-3.7-flash down to gemini-3.5-flash). Please try again in a moment.';
  }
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
 * Robust JSON extraction and parsing helper (used if model provides JSON or for mistake reviews)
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

export interface NormalizeRevisionContext {
  subject?: Subject;
  /** The task number read from the exam (e.g. "2.1"). Overrides the model's value for a single task. */
  questionId?: string;
  responseText: string;
  /** Known maximum for a single graded task (e.g. "7 p." read from the exam). Overrides the model's value. */
  knownMaxScore?: number;
  taskLabel?: string;
}

/**
 * Turns the model's JSON into a RevisionGradingResult: clamps scores, canonicalizes skills
 * (falling back to keyword inference) and fills defaults.
 */
export function normalizeRevisionResult(parsed: any, ctx: NormalizeRevisionContext): RevisionGradingResult {
  const subject = (parsed.subject || ctx.subject || 'math') as Subject;
  const rawTasks = Array.isArray(parsed.tasks) ? parsed.tasks : [parsed];
  const singleTask = rawTasks.length === 1;
  const enforceMax = ctx.knownMaxScore && ctx.knownMaxScore > 0 && singleTask ? ctx.knownMaxScore : undefined;

  const normalizedTasks: GradedRevisionTask[] = rawTasks.map((t: any, idx: number) => {
    const taskId = String((singleTask && ctx.questionId) || t.taskId || ctx.questionId || `Task ${idx + 1}`);
    const maxScore = enforceMax ?? (Number(t.maxScore) || 12);
    const rawScore = Number(t.score);
    const score = Math.min(maxScore, Math.max(0, Number.isFinite(rawScore) ? rawScore : 0));
    const status = score > 0 ? 'completed' : 'incomplete';
    const result = score === maxScore ? 'correct' : score > 0 ? 'partially_correct' : 'incorrect';

    let taskSkills: TaskSkill[] = [];
    if (Array.isArray(t.skills) && t.skills.length > 0) {
      for (const sk of t.skills) {
        const rawSkillName = typeof sk === 'string' ? sk : sk?.skill;
        const canonicalName = canonicalizeSkill(rawSkillName, subject);
        const perf = (sk?.performance === 'strong' || sk?.performance === 'adequate' || sk?.performance === 'weak')
          ? sk.performance
          : score === maxScore ? 'strong' : score >= maxScore * 0.5 ? 'adequate' : 'weak';

        if (canonicalName && !taskSkills.some((existing) => existing.skill === canonicalName)) {
          taskSkills.push({ skill: canonicalName, performance: perf });
        }
      }
    }

    if (taskSkills.length === 0) {
      const text = `${t.taskTitle || taskId} ${t.correctApproach || ''} ${t.whatIsCorrect || ''} ${t.pointsLostExplanation || ''}`;
      taskSkills = [
        {
          skill: inferSkillFromText(text, subject),
          performance: score === maxScore ? 'strong' : score >= maxScore * 0.5 ? 'adequate' : 'weak',
        },
      ];
    }

    return {
      taskId,
      taskTitle: t.taskTitle || undefined,
      score,
      maxScore,
      status,
      result,
      skills: taskSkills,
      criteriaChecklist: Array.isArray(t.criteriaChecklist) ? t.criteriaChecklist : undefined,
      whatIsCorrect: String(t.whatIsCorrect || 'Steps and calculations verified against HVP.'),
      pointsLostExplanation: score === maxScore ? String(t.pointsLostExplanation || 'None. All criteria fulfilled.') : String(t.pointsLostExplanation || 'Deductions per YTL marking guide.'),
      errorClassification: t.errorClassification || (score === maxScore ? 'None' : 'reasoning_error'),
      correctApproach: String(t.correctApproach || ''),
      alternativePaths: t.alternativePaths ? String(t.alternativePaths) : undefined,
    };
  });

  const totalScore = normalizedTasks.reduce((acc, t) => acc + t.score, 0);
  const maxScore = normalizedTasks.reduce((acc, t) => acc + t.maxScore, 0);

  return {
    id: 'rev_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
    createdAt: new Date().toISOString(),
    subject,
    taskLabel: ctx.taskLabel || parsed.taskLabel || ctx.questionId || normalizedTasks[0]?.taskId || 'Revision Problem',
    totalScore,
    maxScore: maxScore || 12,
    tasks: normalizedTasks,
    rawReport: ctx.responseText,
    confidence: parsed.confidence === 'Low' ? 'Low' : parsed.confidence === 'Medium' ? 'Medium' : 'High',
    confidenceNotes: parsed.confidenceNotes,
  };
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

/**
 * Grades ONE answer typed in a browser exam (e.g. Valkolakki.com) against that task's HVP text.
 * Input is plain text (equations as $LaTeX$) plus pasted screenshots, so no PDF upload and no
 * context cache: the request is small.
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

  let lastError: any = null;
  for (const model of REVISION_MODEL_CASCADE) {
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

      const responseText = response?.text || '';
      if (!responseText) throw new Error(`Model ${model} returned an empty response.`);

      const parsed = robustJsonParse<any>(responseText);
      if (!parsed || typeof parsed !== 'object') {
        throw new Error(`Model ${model} output was not valid structured JSON.`);
      }

      const result = normalizeRevisionResult(parsed, {
        subject: params.subject,
        questionId: params.questionId,
        responseText,
        knownMaxScore: params.maxScore,
      });
      return {
        ...result,
        subject: params.subject,
        source: params.source,
        examKey: params.examKey,
        examTitle: params.examTitle,
        hvpVersion: params.hvpVersion,
        taskLabel: params.examTitle ? `${params.examTitle} · ${params.questionId}` : result.taskLabel,
      };
    } catch (err: any) {
      lastError = err;
      console.warn(`[gradeTypedAnswer] Model ${model} failed, cascading to next tier...`, err?.message || err);
    }
  }

  throw lastError || new Error('Typed-answer grading failed across all cascading models.');
}
