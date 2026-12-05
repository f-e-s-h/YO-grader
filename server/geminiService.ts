import { GoogleGenAI, ThinkingLevel, MediaResolution, HarmCategory, HarmBlockThreshold } from '@google/genai';
import crypto from 'crypto';
import {
  getGradingSystemPrompt,
  getMistakeReviewSystemPrompt,
  getHintLadderSystemPrompt,
  getTypedAnswerSystemPrompt,
  buildTypedAnswerUserPrompt,
  MathLevel,
  FeedbackLanguage,
} from './gradingPrompts';
import {
  GradedExam,
  MistakeReviewItem,
  MistakeReviewResult,
  PostExamActionPlan,
  ExamTask,
  TaskError,
  TaskSkill,
  RevisionGradingResult,
  GradedRevisionTask,
  RevisionCriterionItem,
  HintLadderResult,
  ParsedExamMetadata,
  ParsedExamTask,
  Subject,
} from '../src/types';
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

export interface UploadedFilePart {
  fieldname: string;
  originalname: string;
  mimetype: string;
  buffer: Buffer;
}

export interface GradeExamRequestParams {
  subject: 'math' | 'physics';
  year: number;
  season: 'spring' | 'autumn';
  examFile?: UploadedFilePart;
  ytlFile?: UploadedFilePart;
  solutionFile?: UploadedFilePart;
  studentFile: UploadedFilePart;
}

/**
 * Computes a cryptographic SHA-256 hex digest of a raw buffer.
 * Guarantees that identical PDF documents are recognized regardless of filename or upload location.
 */
export function computeBufferSha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * In-memory registry for active Gemini context caches to avoid recreating
 * identical caches across exam grading, revision queries, and hint requests.
 */
interface ActiveContextCache {
  name: string;
  model: string;
  expiresAt: number;
  sha256?: string;
  examKey?: string;
}

const contextCacheStore = new Map<string, ActiveContextCache>();

// In-memory reference document store indexed by SHA-256, examKey, and examId
const referenceFilesByHash = new Map<string, UploadedFilePart>();
const referenceFilesByExamKey = new Map<string, UploadedFilePart>();
const referenceFilesByExamId = new Map<string, UploadedFilePart>();

/**
 * Registers an uploaded reference document (YTL HVP, solution, exam paper) into
 * the memory cache so other tools (Revision Grader, Hint Ladder) can access it without re-upload.
 */
export function registerReferenceFile(
  file: UploadedFilePart,
  meta?: { examKey?: string; examId?: string }
): string {
  const sha256 = computeBufferSha256(file.buffer);
  referenceFilesByHash.set(sha256, file);
  if (meta?.examKey) {
    referenceFilesByExamKey.set(meta.examKey, file);
  }
  if (meta?.examId) {
    referenceFilesByExamId.set(meta.examId, file);
  }
  return sha256;
}

/**
 * Retrieves a stored reference file by content SHA-256, exam key (e.g. math_2022_autumn), or examId.
 */
export function getStoredReferenceFile(criteria: {
  sha256?: string;
  examKey?: string;
  examId?: string;
}): UploadedFilePart | undefined {
  if (criteria.sha256 && referenceFilesByHash.has(criteria.sha256)) {
    return referenceFilesByHash.get(criteria.sha256);
  }
  if (criteria.examKey && referenceFilesByExamKey.has(criteria.examKey)) {
    return referenceFilesByExamKey.get(criteria.examKey);
  }
  if (criteria.examId && referenceFilesByExamId.has(criteria.examId)) {
    return referenceFilesByExamId.get(criteria.examId);
  }
  return undefined;
}

/**
 * Checks whether an active reference file or Gemini context cache exists for the given criteria.
 */
export function checkHasReference(criteria: {
  sha256?: string;
  examKey?: string;
  examId?: string;
}): { hasReference: boolean; examKey?: string; sha256?: string; expiresAt?: number } {
  const file = getStoredReferenceFile(criteria);
  let expiresAt: number | undefined;

  // Check if there is an active context cache
  for (const [, cache] of contextCacheStore.entries()) {
    if (cache.expiresAt > Date.now() + 60000) {
      if (criteria.sha256 && cache.sha256 === criteria.sha256) {
        expiresAt = cache.expiresAt;
        break;
      }
      if (criteria.examKey && cache.examKey === criteria.examKey) {
        expiresAt = cache.expiresAt;
        break;
      }
    }
  }

  return {
    hasReference: !!file || !!expiresAt,
    examKey: criteria.examKey,
    sha256: criteria.sha256 || (file ? computeBufferSha256(file.buffer) : undefined),
    expiresAt,
  };
}

/**
 * Attempts to retrieve an active context cache or creates a new one with 4h TTL (14400s).
 * Uses SHA-256 content hashing so that if the user renames a PDF or uploads it in a different
 * tool (e.g. Revision Grader, Hint Ladder), the system instantly recognizes the identical bytes
 * and attaches to the existing cache without redundant uploads or token waste.
 */
export async function getOrCreateExamContextCache(
  ai: GoogleGenAI,
  model: string,
  identifier: {
    sha256?: string;
    examKey?: string;
    examId?: string;
  },
  referenceParts: any[],
  systemPrompt: string
): Promise<string | null> {
  try {
    const keysToCheck: string[] = [];
    if (identifier.sha256) keysToCheck.push(`${model}:hash:${identifier.sha256}`);
    if (identifier.examKey) keysToCheck.push(`${model}:exam:${identifier.examKey}`);
    if (identifier.examId) keysToCheck.push(`${model}:examId:${identifier.examId}`);

    // 1. Check for an active cache in our store matching any identifier key
    for (const key of keysToCheck) {
      const existing = contextCacheStore.get(key);
      if (existing && existing.expiresAt > Date.now() + 60000) {
        console.log(`[contextCache] Binary/Key Cache HIT: Reusing active Gemini context cache: ${existing.name} (key: ${key})`);
        // Cross-register under any other keys so future lookups are immediate
        for (const k of keysToCheck) {
          contextCacheStore.set(k, existing);
        }
        return existing.name;
      }
    }

    if (referenceParts.length === 0) {
      return null;
    }

    // 2. If no active cache exists, create one with Gemini
    const primaryKey = identifier.examKey || (identifier.sha256 ? `hash_${identifier.sha256.substring(0, 12)}` : 'ref');
    const sanitizedKey = `yo_${primaryKey}`.replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 40);

    console.log(`[contextCache] Creating new context cache for ${sanitizedKey} (${model}) with ${referenceParts.length} doc(s)...`);
    const cache = await ai.caches.create({
      model,
      config: {
        displayName: sanitizedKey,
        contents: [
          {
            role: 'user',
            parts: referenceParts,
          },
        ],
        systemInstruction: systemPrompt,
        ttl: '14400s', // 4 hours TTL
      },
    });

    if (cache?.name) {
      console.log(`[contextCache] Context cache created successfully: ${cache.name} (4h TTL)`);
      const entry: ActiveContextCache = {
        name: cache.name,
        model,
        expiresAt: Date.now() + (14400 - 120) * 1000, // 4 hours minus 2 min buffer
        sha256: identifier.sha256,
        examKey: identifier.examKey,
      };

      for (const k of keysToCheck) {
        contextCacheStore.set(k, entry);
      }
      return cache.name;
    }
  } catch (err: any) {
    console.info(
      `[contextCache] Context caching not applied (${err?.message || err}). Falling back seamlessly to inline reference ingestion.`
    );
  }
  return null;
}

/**
 * The exact grading user prompt sent on every "Grade Exam" execution.
 * Configured with concise LaTeX, streamlined formatting rules, and official YTL task structures:
 * - Long Math: 13 tasks total, answer 10 (Part A tasks 1–6 answer 5; Part B1 tasks 7–10 answer 3; Part B2 tasks 11–13 answer 2). All 12p each.
 * - Physics: 11 tasks total, answer 7 (Part 1 auto-graded 20p; Part 2 tasks 2–8 answer 4, 15p each; Part 3 tasks 9–11 answer 2, 20p each).
 */
export const EXACT_GRADING_USER_PROMPT =
  'Grade my submitted answers for this examination. Use the official YTL assessment instructions and official solution as the primary authority for scoring. Grade each answered task independently, award partial credit where justified, and do not infer reasoning that I did not submit. First solve each task yourself, then compare my actual answer against the official criteria. Treat the visual PDF as authoritative if extracted text is malformed.\n\n' +
  'OFFICIAL YTL EXAM STRUCTURE AND TASK VALUES:\n' +
  '- Long Mathematics (MAA): 13 tasks in exam, answer 10. All tasks are 12 points each. (Part A tasks 1–6, answer 5; Part B1 tasks 7–10, answer 3; Part B2 tasks 11–13, answer 2). Total 120 points.\n' +
  '- Physics (FY): 11 tasks in exam, answer 7. Part 1 is auto-graded (Task 1, 20p). Part 2 contains 7 tasks (Tasks 2–8, 15p each, answer 4). Part 3 contains 3 tasks (Tasks 9–11, 20p each, answer 2). Subtasks can exist (e.g. 2.1, 2.2), but each task total is ALWAYS 15p in Part 2 and 20p in Part 3. Total 120 points.\n\n' +
  'CRITICAL CONCISENESS & COVERAGE DIRECTIVES:\n' +
  '1. Complete Coverage: Grade EVERY task that the student answered across the entire submission from first to last before printing the final total score summary. Do not omit or stop before finishing every answered task.\n' +
  '2. Streamlined Per-Task Format: Keep justifications compact and high-density:\n' +
  '   - If a task earns full marks (e.g. 15/15 p in Physics Part 2, 20/20 p in Physics Part 3, or 12/12 p in Long Math), write a single concise sentence under "### What is correct" (e.g. "- Fully correct; all steps and final answer comply with YTL criteria.") and leave deductions blank.\n' +
  '   - If points are lost, state the exact point deduction and physical/mathematical cause in 1-2 direct bullet points under "### Points lost" and "### Why". Keep "### Correct approach" to 1-2 sentences.\n' +
  '3. Concise LaTeX: Avoid sprawling multi-line algebraic scratchpad expansions or repeating elementary arithmetic steps. Wrap key formulas and expressions in standard LaTeX delimiters ($...$ for inline, $$...$$ for display) so they render cleanly in the UI.';

/**
 * Default ordered model cascade for full exams: starts at gemini-3.8-flash
 */
export const FLASH_MODEL_CASCADE = [
  'gemini-3.8-flash',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
] as const;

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

interface SkillPattern {
  skill: string;
  weight: number;
  pattern: RegExp;
}

const MATH_PATTERNS: SkillPattern[] = [
  // Induction (MAA11)
  { skill: 'induction', weight: 14, pattern: /\b(?:induktio|induktioväite|induktion\s+askel|induktio-oletus|induction|inductive\s+step|base\s+case)\w*/i },
  { skill: 'induction', weight: 8, pattern: /\b(?:jaollisuus|alkuluku|kongruenssi|divisibility|prime\s+number)\w*/i },

  // Proof & Reasoning (MAA11)
  { skill: 'proof_and_reasoning', weight: 12, pattern: /\b(?:todista(?:minen)?|epäsuora\s+todistus|ristiriitatodistus|vastaoletus|matemaattinen\s+päättely|proof\s+by\s+contradiction|prove\s+that|logical\s+reasoning)\b/i },

  // Calculus (MAA6, MAA7, MAA8)
  { skill: 'calculus', weight: 10, pattern: /\b(?:jatkuv(?:uus|a|at|an|aan)?|epäjatkuv(?:uus|a)?|continuity|continuous)\b/i },
  { skill: 'calculus', weight: 10, pattern: /\b(?:derivaat\w*|derivoi\w*|differentioi\w*|differentiat\w*|derivative\w*|väliarvolause|bolzano|mean\s+value\s+theorem)\b/i },
  { skill: 'calculus', weight: 10, pattern: /\b(?:integraal\w*|integroi\w*|integroituv\w*|integrointi\w*|integral\w*|integrat\w*|antiderivative)\b/i },
  { skill: 'calculus', weight: 8, pattern: /\b(?:raja-arvo|ääriarvo|käännepiste|inflection\s+point|limit|local\s+maximum|local\s+minimum|extrema)\w*/i },
  { skill: 'calculus', weight: 8, pattern: /\b(?:differentiaaliyhtälö|differential\s+equation|riemann)\w*/i },
  { skill: 'calculus', weight: 5, pattern: /\b(?:tangentin\s+kulmakerroin|tangent\s+line|rate\s+of\s+change|kasvava|vähenevä)\b/i },

  // Vectors (MAA4)
  { skill: 'vectors', weight: 10, pattern: /\b(?:vektori|vektorit|vektoria|vektoreiden|vektorilaskenta|vectors?|vector\s+algebra)\w*/i },
  { skill: 'vectors', weight: 10, pattern: /\b(?:skalaaritulo|pisteytulo|pistetulo|ristitulo|normaalivektori|suuntavektori|paikkavektori|dot\s+product|cross\s+product|normal\s+vector)\w*/i },
  { skill: 'vectors', weight: 6, pattern: /\b(?:ortogonaali\w*|yhdensuuntainen\s+vektori|kohtisuora\s+vektori|orthogonal|collinear)\b/i },

  // Trigonometry (MAA8 / MAA3)
  { skill: 'trigonometry', weight: 10, pattern: /\b(?:trigonometr\w*|siniyhtälö|kosiniyhtälö|tangenttiyhtälö|trigonometric\s+function\w*)\b/i },
  { skill: 'trigonometry', weight: 7, pattern: /\b(?:sinilause|kosinilause|law\s+of\s+sines|law\s+of\s+cosines)\b/i },
  { skill: 'trigonometry', weight: 6, pattern: /\b(?:sin\(|cos\(|tan\(|arcsin|arccos|arctan)\b/i },

  // Probability (MAA10)
  { skill: 'probability', weight: 10, pattern: /\b(?:todennäköisy\w*|kombinatoriik\w*|satunnaismuuttuj\w*|probabilit\w*|combinatorics)\b/i },
  { skill: 'probability', weight: 8, pattern: /\b(?:binomijakauma|normaalijakauma|tiheysfunktio|kertymäfunktio|odotusarvo|binomial\s+distribution|normal\s+distribution|expected\s+value)\w*/i },
  { skill: 'probability', weight: 6, pattern: /\b(?:kombinaatio|permutaatio|combinations?|permutations?)\w*/i },

  // Statistics (MAA10)
  { skill: 'statistics', weight: 10, pattern: /\b(?:tilasto\w*|keskihajonta|varianssi|korrelaatio|regressio|kvartiili|otanta|statistics?|standard\s+deviation|variance|quartile)\w*/i },

  // Geometry (MAA3, MAA5)
  { skill: 'geometry', weight: 10, pattern: /\b(?:kolmio|ympyrä|pallo|kartio|särmiö|lieriö|pyramidi|monikulmio|triangle|circle|sphere|cone|cylinder|pyramid|polygon)\w*/i },
  { skill: 'geometry', weight: 8, pattern: /\b(?:yhdenmuotois\w*|hypotenuusa|kateetti|pinta-ala|tilavuus|similar\s+triangles?|hypotenuse|area|volume)\b/i },
  { skill: 'geometry', weight: 6, pattern: /\b(?:geometr\w*|avaruusgeometria|tasogeometria|geometry)\b/i },

  // Numerical Methods (MAA12)
  { skill: 'numerical_methods', weight: 10, pattern: /\b(?:numeerinen|newtonin\s+menetelmä|puolitusmenetelmä|iteraatio|trapezi\w*|approksimaatio|numerical\s+method\w*|newton-raphson|bisection\s+method|iteration)\w*/i },

  // Functions (MAA2)
  { skill: 'functions', weight: 7, pattern: /\b(?:määrittelyjoukko|arvojoukko|käänteisfunktio|yhdistetty\s+funktio|parillinen\s+funktio|pariton\s+funktio|domain|range|inverse\s+function|composite\s+function)\b/i },

  // Algebra (MAA2, MAA9)
  { skill: 'algebra', weight: 6, pattern: /\b(?:yhtälöpari|yhtälöryhmä|epäyhtälö|murtolauseke|itseisarvo|polynomi|nollakohta|juuriyhtälö|system\s+of\s+equations|inequalit\w*|polynomial\w*|radical\s+equation|absolute\s+value)\w*/i },
  { skill: 'algebra', weight: 5, pattern: /\b(?:logaritm\w*|eksponentti\w*|potenssi\w*|logarithm\w*|exponent\w*|powers?)\b/i },
  { skill: 'algebra', weight: 3, pattern: /\b(?:yhtälö|equations?)\b/i },
];

const PHYSICS_PATTERNS: SkillPattern[] = [
  // Optics (FY5)
  { skill: 'optics', weight: 11, pattern: /\b(?:optiik\w*|taittumis\w*|snell\w*|kokonaisheijastus|linssi|kuvastin|peili|dispersio|hila|optics?|refraction|reflection|total\s+internal\s+reflection|lens(?:es)?|mirrors?|diffraction\s+grating)\b/i },

  // Waves & Oscillations (FY5)
  { skill: 'waves', weight: 11, pattern: /\b(?:aaltoliik\w*|värähdys\w*|aallonpituus|interferenssi|diffraktio|seisova\s+aalto|doppler|harmoninen|waves?|wavelength|oscillation\w*|standing\s+wave|resonance|sound\s+wave)\b/i },

  // Thermodynamics (FY2)
  { skill: 'thermodynamics', weight: 11, pattern: /\b(?:termodynamiik\w*|lämpöoppi|lämpötila|ominaislämpökapasiteetti|olomuodonmuutos|höyrystymis\w*|sulamis\w*|ideaalikaasu|adiabaattinen|isoterminen|isobaarinen|isokoorinen|thermodynamics?|specific\s+heat|latent\s+heat|vaporization|evaporation|cooling|heat\s+transfer|thermal|gas\s+laws?|ideal\s+gas|p\s*\\Delta\s*V|Q\s*=\s*c\s*m)\b/i },

  // Electricity & Circuits (FY3, FY6)
  { skill: 'electricity', weight: 11, pattern: /\b(?:sähköoppi|sähkökenttä|sähkövirta|jännite|ohmin\s+laki|kirchhoff\w*|kondensaattori|kapasitanssi|rc-piiri|resistanssi|diodi|polttolaite|puolijohde|electricity|circuit\w*|resistor\w*|resistance|capacitor\w*|capacitance|voltage|ohms?\s+law|diode|cautery|semiconductor)\b/i },

  // Magnetism & Induction (FY6)
  { skill: 'magnetism', weight: 11, pattern: /\b(?:magnetism\w*|magneetti\w*|lorentz\w*|magneettivuo\w*|induktio\w*|indusoi\w*|faraday\w*|lenz\w*|muuntaja\w*|vaihtovirta\w*|magnetic\s+field|magnetic\s+flux|electromagnetic\s+induction|lorentz\s+force|transformer|alternating\s+current)\b/i },
  { skill: 'magnetism', weight: 11, pattern: /sähkömagneetti\w*/i },

  // Modern Physics & Nuclear (FY7, FY8)
  { skill: 'modern_physics', weight: 11, pattern: /\b(?:valosähköinen|foton\w*|kvantti\w*|de\s+broglie|spektri|radioaktiiv\w*|puoliintumisaika|alfahajoaminen|beetahajoaminen|sidosenergia|fissio|fuusio|ydinfysiikka|hiiliajoitus|modern\s+physics|photoelectric|photons?|quantum|half-life|radioactiv\w*|decay|nuclear\s+reaction|carbon\s+dating|binding\s+energy)\b/i },

  // Momentum & Collisions (FY4)
  { skill: 'momentum', weight: 11, pattern: /\b(?:liikemäärä\w*|impulssi|törmäys|kimmoton|kimmoisa|momentums?|impulse|collisions?|inelastic|elastic\s+collision)\b/i },

  // Energy & Work (FY4)
  { skill: 'energy', weight: 9, pattern: /\b(?:liike-energia|potentiaalienergia|mekaaninen\s+energia|energian\s+säilymislaki|hyötysuhde|teho|työ-energiaperiaate|kinetic\s+energy|potential\s+energy|conservation\s+of\s+energy|efficiency|work-energy)\b/i },

  // Circular Motion (FY4)
  { skill: 'circular_motion', weight: 11, pattern: /\b(?:ympyräliik\w*|keskihakuisvoima|keskihaku\w*|ratanopeus|kiertoaika|pyörimisliike|hitausmomentti|circular\s+motion|centripetal\s+force|centripetal\s+acceleration|orbital\s+period|moment\s+of\s+inertia|rotation)\b/i },

  // Gravitation (FY4)
  { skill: 'gravitation', weight: 11, pattern: /\b(?:gravitaatio\w*|painovoima\w*|satelliitti|kepler\w*|gravitation\w*|gravity|satellites?|escape\s+velocity)\b/i },

  // Experimental & Data
  { skill: 'experimental_methods', weight: 11, pattern: /\b(?:mittausepävarmuus|virhearvio|mittausvirhe|kokeellinen\s+asetelma|kokeellinen\s+tutkimus|measurement\s+error|uncertainty|experimental\s+design|error\s+analysis)\w*/i },
  { skill: 'data_analysis', weight: 10, pattern: /\b(?:sovitus|regressio|graafinen\s+integrointi|kuvaajan\s+sovitus|kulmakerroin|curve\s+fitting|linear\s+regression|graphical\s+analysis)\w*/i },

  // Mechanics (base)
  { skill: 'mechanics', weight: 6, pattern: /\b(?:kinematiikka|dynamiikka|tasainen\s+kiihtyvyys|newtonin\s+lait?|kitkakerroin|ilmanvastus|vääntömomentti|tasapainoehto|heittoliike|pudotusliike|kinematics|dynamics|friction|torque|static\s+equilibrium|projectile\s+motion|free\s+fall)\b/i },
];

/**
 * Infers an appropriate skill tag using a deterministic, weighted bilingual LOPS curriculum dictionary.
 * Priority:
 * 1. Explicit task title (e.g. "Task 4: Kirurginen polttolaite", weight multiplier: 10x)
 * 2. Problem statement / solution physics (weight multiplier: 3x)
 * 3. Contextual student error logs / explanation text (weight multiplier: 1x)
 */
function inferSkill(
  subject: Subject,
  taskTitle: string,
  problemText: string,
  contextText: string
): string {
  if (subject === 'chemistry') {
    return inferSkillFromText(`${taskTitle} ${problemText} ${contextText}`, 'chemistry');
  }
  const patterns = subject === 'math' ? MATH_PATTERNS : PHYSICS_PATTERNS;
  const scores: Record<string, number> = {};

  const cleanTitle = (taskTitle || '').toLowerCase();
  const cleanProblem = (problemText || '').toLowerCase();
  const cleanContext = (contextText || '').toLowerCase();

  for (const { skill, weight, pattern } of patterns) {
    if (!scores[skill]) scores[skill] = 0;

    // Highest priority: Official Task Title (e.g. "Task 6: Sähkömagneettinen induktio")
    if (cleanTitle && pattern.test(cleanTitle)) {
      scores[skill] += weight * 10;
    }

    // High priority: Problem statement / correct physics approach
    if (cleanProblem && pattern.test(cleanProblem)) {
      scores[skill] += weight * 3;
    }

    // Low priority: Context / student work / error notes
    if (cleanContext && pattern.test(cleanContext)) {
      scores[skill] += weight * 1;
    }
  }

  let bestSkill = '';
  let maxScore = 0;

  for (const [skill, score] of Object.entries(scores)) {
    if (score > maxScore) {
      maxScore = score;
      bestSkill = skill;
    }
  }

  // If score > 0, return the highest-scoring candidate.
  // Otherwise, only fallback to default curriculum baseline as last resort.
  if (maxScore > 0 && bestSkill) {
    return bestSkill;
  }

  return subject === 'math' ? 'algebra' : 'mechanics';
}

/**
 * Parses the YTL Markdown output report as specified by the verbatim system instructions.
 */
export function parseGradingMarkdown(
  rawText: string,
  subject: 'math' | 'physics',
  year: number,
  season: 'spring' | 'autumn'
): GradedExam {
  // First check if the model provided raw JSON
  if (rawText.trim().startsWith('{') || (rawText.includes('"tasks"') && rawText.includes('"exam"'))) {
    try {
      const parsedJson = robustJsonParse<any>(rawText);
      if (parsedJson.exam && Array.isArray(parsedJson.tasks)) {
        return {
          id: 'exam_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
          exam: {
            subject,
            year: Number(year) || parsedJson.exam.year || new Date().getFullYear(),
            season: season || parsedJson.exam.season || 'spring',
            score: parsedJson.exam.score ?? 0,
            maxScore: parsedJson.exam.maxScore ?? 120,
            percentage: parsedJson.exam.percentage ?? 0,
          },
          tasks: parsedJson.tasks,
          createdAt: new Date().toISOString(),
          lowConfidence: !!parsedJson.lowConfidence,
          lowConfidenceReason: parsedJson.lowConfidenceReason,
          rawReport: rawText,
        };
      }
    } catch {
      // Fall through to markdown parsing
    }
  }

  // Parse Table Errors from "## ERROR LOG"
  const errorMap: Record<string, TaskError[]> = {};
  const tableRowRegex = /\|\s*([0-9a-zA-Z\.\-_]+)\s*\|\s*([^|\n]+?)\s*\|\s*([^|\n]+?)\s*\|\s*([0-9]+)\s*\|\s*([^|\n]*?)\s*\|/g;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = tableRowRegex.exec(rawText)) !== null) {
    const rawTaskId = rowMatch[1].trim();
    if (rawTaskId.toLowerCase() === 'task' || rawTaskId.includes('---')) continue;

    const errorItem: TaskError = {
      description: rowMatch[2].trim(),
      category: rowMatch[3].trim().replace(/\s+/g, '_').toLowerCase(),
      pointsLost: parseInt(rowMatch[4], 10) || 0,
    };

    if (!errorMap[rawTaskId]) {
      errorMap[rawTaskId] = [];
    }
    errorMap[rawTaskId].push(errorItem);
  }

  // Parse individual task blocks: ## Task X or ## Task X: Title
  const tasks: ExamTask[] = [];
  const taskBlockRegex = /(?:^|\n)##+\s*Task\s+([0-9a-zA-Z\.\-_]+)(?:[ \t]*:[ \t]*([^\n]*))?([\s\S]*?)(?=(?:\n##+\s*Task\s+[0-9a-zA-Z\.\-_]+|\n##+\s*(?:TOTAL\s*SCORE|FINAL\s*EXAM\s*REPORT|PERFORMANCE\s*ANALYSIS|ERROR\s*LOG)|$))/gi;

  let taskMatch: RegExpExecArray | null;
  let hasLowConfidenceTask = false;
  let lowConfidenceReason = '';

  while ((taskMatch = taskBlockRegex.exec(rawText)) !== null) {
    const taskId = taskMatch[1].trim();
    const headerTitle = (taskMatch[2] || '').trim();
    const taskContent = taskMatch[3].trim();

    // Extract Score: X / Y
    const scoreMatch = /Score\s*[:=]?\s*([0-9]+)\s*\/\s*([0-9]+)/i.exec(taskContent);
    const score = scoreMatch ? parseInt(scoreMatch[1], 10) : 0;
    
    // Official YTL point allocation:
    // Long Math: 12p for every task
    // Physics: Task 1 (20p), Tasks 2–8 in OSA 2 (15p each), Tasks 9–11 in OSA 3 (20p each)
    const taskNum = parseInt(taskId.match(/\d+/)?.[0] || '0', 10);
    const defaultMax = subject === 'physics'
      ? (taskNum === 1 ? 20 : taskNum >= 9 ? 20 : 15)
      : 12;
    const maxScore = scoreMatch ? parseInt(scoreMatch[2], 10) : defaultMax;

    // Confidence: High / Medium / Low
    const confMatch = /Confidence\s*[:=]?\s*(High|Medium|Low)/i.exec(taskContent);
    const confidence = confMatch ? confMatch[1] : 'High';
    if (confidence.toLowerCase() === 'low') {
      hasLowConfidenceTask = true;
      lowConfidenceReason = `Task ${taskId} had low confidence due to ambiguous or unreadable submission.`;
    }

    // Sections
    const whatIsCorrectMatch = /###\s*What is correct\s*([\s\S]*?)(?=###|$)/i.exec(taskContent);
    const whatIsCorrect = whatIsCorrectMatch ? whatIsCorrectMatch[1].trim() : '';

    const pointsLostMatch = /###\s*Points lost\s*([\s\S]*?)(?=###|$)/i.exec(taskContent);
    const pointsLostText = pointsLostMatch ? pointsLostMatch[1].trim() : '';

    const whyMatch = /###\s*Why\s*([\s\S]*?)(?=###|$)/i.exec(taskContent);
    const whyText = whyMatch ? whyMatch[1].trim() : '';

    const errorClassMatch = /###\s*Error classification\s*([\s\S]*?)(?=###|$)/i.exec(taskContent);
    const errorClassText = errorClassMatch ? errorClassMatch[1].trim() : '';

    const correctApproachMatch = /###\s*Correct (?:approach|physics)\s*([\s\S]*?)(?=###|$)/i.exec(taskContent);
    const correctApproachText = correctApproachMatch ? correctApproachMatch[1].trim() : '';

    // Status and Result determination
    const isUnattempted =
      taskContent.toLowerCase().includes('not attempted') ||
      taskContent.toLowerCase().includes('unanswered') ||
      taskContent.toLowerCase().includes('did not answer');

    let status: 'completed' | 'incomplete' | 'not_attempted' = 'completed';
    let result: 'correct' | 'partially_correct' | 'incorrect' | null = 'correct';

    if (isUnattempted) {
      status = 'not_attempted';
      result = null;
    } else if (score === maxScore) {
      status = 'completed';
      result = 'correct';
    } else if (score > 0) {
      status = 'completed';
      result = 'partially_correct';
    } else {
      status = 'completed';
      result = 'incorrect';
    }

    // Errors
    let errors: TaskError[] = errorMap[taskId] || [];
    if (errors.length === 0 && score < maxScore && !isUnattempted) {
      const lost = maxScore - score;
      const cleanDesc = whyText || pointsLostText || 'Deduction according to YTL marking criteria.';
      const cleanCat = errorClassText.split('\n')[0].replace(/^-\s*/, '').replace(/[:.]/g, '').trim().replace(/\s+/g, '_').toLowerCase() || 'reasoning_error';
      errors.push({
        category: cleanCat || 'reasoning_error',
        pointsLost: lost,
        description: cleanDesc,
      });
    }

    // 1. Check for explicit Skill: <tag> in the LLM markdown
    const explicitSkillMatch = /(?:^|\n)\*?\*?Skill\*?\*?\s*[:=]\s*([^\n\r]+)/i.exec(taskContent);
    let skillName = '';
    if (explicitSkillMatch) {
      const rawTag = explicitSkillMatch[1].replace(/[*_`]/g, '').trim();
      const canonical = canonicalizeSkill(rawTag, subject);
      if (canonical) {
        skillName = canonical;
      }
    }

    // 2. Fallback to multi-tier weighted inference if explicit tag is absent or unknown
    if (!skillName) {
      const firstLine = taskContent.split('\n')[0].replace(/^[:\s\-]+/, '').trim();
      const combinedTitle = [headerTitle, firstLine.startsWith('Skill:') || firstLine.startsWith('Score:') ? '' : firstLine]
        .filter(Boolean)
        .join(' ');

      skillName = inferSkill(
        subject,
        combinedTitle,
        `${correctApproachText} ${whatIsCorrect}`,
        `${taskContent} ${errorClassText} ${whyText}`
      );
    }

    const performance: 'strong' | 'adequate' | 'weak' =
      score === maxScore ? 'strong' : score >= maxScore * 0.5 ? 'adequate' : 'weak';

    const skills: TaskSkill[] = [
      {
        skill: skillName,
        performance,
      },
    ];

    // Build concise explanation
    let gradingExplanation = whyText;
    if (!gradingExplanation && whatIsCorrect) {
      gradingExplanation = whatIsCorrect;
    }
    if (!gradingExplanation) {
      gradingExplanation = score === maxScore ? 'All steps solved in accordance with YTL criteria.' : 'Evaluated according to official YTL criteria.';
    }

    tasks.push({
      taskId,
      score,
      maxScore,
      status,
      result,
      errors,
      skills,
      gradingExplanation,
    });
  }

  // Parse Total Score & Percentage
  const totalScoreMatch = /(?:##\s*)?TOTAL\s*SCORE\s*[:\n\r*#]+\s*([0-9]+)\s*\/\s*([0-9]+)/i.exec(rawText);
  let totalScore = totalScoreMatch ? parseInt(totalScoreMatch[1], 10) : 0;
  let maxScore = totalScoreMatch ? parseInt(totalScoreMatch[2], 10) : 120;

  // If total score wasn't explicitly parsed, compute from tasks (scale to official 120)
  if (!totalScoreMatch && tasks.length > 0) {
    totalScore = tasks.reduce((sum, t) => sum + t.score, 0);
    maxScore = 120;
  }

  const percentageMatch = /(?:##\s*)?PERCENTAGE\s*[:\n\r*#]+\s*([0-9]+(?:\.[0-9]+)?)\s*%/i.exec(rawText);
  let percentage = percentageMatch ? Math.round(parseFloat(percentageMatch[1])) : 0;
  if (!percentageMatch && maxScore > 0) {
    percentage = Math.round((totalScore / maxScore) * 100);
  }

  // Global reliability check
  const reliabilityMatch = /##\s*GRADING\s*RELIABILITY\s*[:\n\r*#]+\s*(?:State:\s*)?(High|Medium|Low)/i.exec(rawText);
  if (reliabilityMatch && reliabilityMatch[1].toLowerCase() === 'low') {
    hasLowConfidenceTask = true;
    if (!lowConfidenceReason) {
      lowConfidenceReason = 'Grading reliability was flagged as Low in the assessment report.';
    }
  }

  return {
    id: 'exam_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
    exam: {
      subject,
      year: Number(year) || new Date().getFullYear(),
      season: season || 'spring',
      score: totalScore,
      maxScore: maxScore || 120,
      percentage,
    },
    tasks,
    createdAt: new Date().toISOString(),
    lowConfidence: hasLowConfidenceTask,
    lowConfidenceReason: hasLowConfidenceTask ? lowConfidenceReason : undefined,
    rawReport: rawText,
  };
}

/**
 * Main Exam Grading Engine
 *
 * Requirements enforced:
 * 1. Fixed Model: gemini-3.8-flash with HIGH thinking/reasoning and 30,000 max output tokens.
 * 2. Subject-Specific System Instructions: Full verbatim Long Math or Physics instructions.
 * 3. Exact User Prompt sent automatically on every run.
 * 4. Input Order:
 *    - Official examination PDF
 *    - Official YTL assessment / HVP PDF
 *    - Official solution PDF
 *    - Student submission PDF/image
 *    followed by the exact user prompt.
 */
export async function gradeExam(params: GradeExamRequestParams): Promise<GradedExam> {
  const ai = getGenAI();

  // Select the dedicated system instruction set based on subject
  const systemPrompt = getGradingSystemPrompt(params.subject);
  const cacheKey = `${params.subject}_${params.year}_${params.season}`;

  // Multimodal input parts:
  // Optimization 1 & 2:
  // - Reference documents (YTL HVP, solutions, exam questions) use MEDIA_RESOLUTION_MEDIUM (~50% token reduction).
  // - Student submission retains MEDIA_RESOLUTION_HIGH for maximum clarity on handwriting & diagrams.
  // - If only YTL HVP is uploaded, we don't need the redundant 60-page solution guide.
  const referenceParts: any[] = [];

  // 1. Official YTL assessment instructions / HVP PDF (Primary authoritative scoring guide)
  let ytlSha256: string | undefined;
  if (params.ytlFile) {
    ytlSha256 = registerReferenceFile(params.ytlFile, { examKey: cacheKey });
    referenceParts.push({
      inlineData: {
        data: params.ytlFile.buffer.toString('base64'),
        mimeType: params.ytlFile.mimetype || 'application/pdf',
      },
      mediaResolution: { level: 'MEDIA_RESOLUTION_MEDIUM' },
    });
  }

  // 2. Official solution / model answer PDF (Secondary reference if provided)
  if (params.solutionFile) {
    registerReferenceFile(params.solutionFile, { examKey: cacheKey });
    referenceParts.push({
      inlineData: {
        data: params.solutionFile.buffer.toString('base64'),
        mimeType: params.solutionFile.mimetype || 'application/pdf',
      },
      mediaResolution: { level: 'MEDIA_RESOLUTION_MEDIUM' },
    });
  }

  // 3. Official examination questions PDF (Optional supplement if provided)
  if (params.examFile) {
    registerReferenceFile(params.examFile, { examKey: cacheKey });
    referenceParts.push({
      inlineData: {
        data: params.examFile.buffer.toString('base64'),
        mimeType: params.examFile.mimetype || 'application/pdf',
      },
      mediaResolution: { level: 'MEDIA_RESOLUTION_MEDIUM' },
    });
  }

  // 4. Student submission PDF/image (HIGH resolution for handwriting & diagrams)
  const studentPart = {
    inlineData: {
      data: params.studentFile.buffer.toString('base64'),
      mimeType: params.studentFile.mimetype || 'application/pdf',
    },
    mediaResolution: { level: 'MEDIA_RESOLUTION_HIGH' },
  };

  const promptPart = {
    text: EXACT_GRADING_USER_PROMPT,
  };

  // Ordered cascade: gemini-3.8-flash -> gemini-3.7-flash -> gemini-3.6-flash -> gemini-3.5-flash
  // Optimization 3: Leverages Gemini Context Caching for static reference materials when available,
  // falling back seamlessly to direct inline ingestion if token count is below cache limits.
  let response: any = null;
  let lastGradingError: any = null;

  for (const model of FLASH_MODEL_CASCADE) {
    try {
      console.log(`[gradeExam] Initiating grading attempt with model: ${model}...`);

      // Attempt context cache creation / retrieval for this model tier using content hash & examKey
      let cachedContentName: string | null = null;
      if (referenceParts.length > 0) {
        cachedContentName = await getOrCreateExamContextCache(
          ai,
          model,
          {
            sha256: ytlSha256,
            examKey: cacheKey,
          },
          referenceParts,
          systemPrompt
        );
      }

      // If cached, reference parts & system instruction are already preserved in Gemini cache
      const contents = cachedContentName
        ? [studentPart, promptPart]
        : [...referenceParts, studentPart, promptPart];

      const modelConfig: any = {
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.HIGH,
        },
        maxOutputTokens: 30000,
        temperature: 0.1,
      };

      if (cachedContentName) {
        modelConfig.cachedContent = cachedContentName;
      } else {
        modelConfig.systemInstruction = systemPrompt;
      }

      response = await callWithRetry(
        async () => {
          return await ai.models.generateContent({
            model,
            contents,
            config: modelConfig,
          });
        },
        2,
        2500,
        `gradeExam (${model})`
      );

      if (response?.text) {
        console.log(`[gradeExam] Successfully received grading output from ${model}`);
        break;
      }
    } catch (err: any) {
      lastGradingError = err;
      console.warn(
        `[gradeExam] Model ${model} encountered an error. Cascading to next model tier in sequence...`,
        err?.message || err
      );
    }
  }

  if (!response?.text) {
    throw (
      lastGradingError ||
      new Error(
        'Grading failed across all cascading models (gemini-3.7-flash, gemini-3.8-flash, gemini-3.6-flash, gemini-3.5-flash).'
      )
    );
  }

  const candidate = response.candidates?.[0];
  console.log('[DEBUG] --- GEMINI GRADING DIAGNOSTICS ---');
  console.log('[DEBUG] finishReason:', candidate?.finishReason);
  console.log('[DEBUG] finishMessage:', candidate?.finishMessage);
  console.log('[DEBUG] usageMetadata:', JSON.stringify(response.usageMetadata, null, 2));
  console.log('[DEBUG] responseText length (chars):', response.text?.length);
  console.log('[DEBUG] responseText last 150 chars:', response.text?.slice(-150));
  console.log('[DEBUG] ----------------------------------');

  const responseText = response.text || '';
  if (!responseText) {
    throw new Error('Gemini returned an empty response during grading.');
  }

  // Parse into structured GradedExam
  const examRecord = parseGradingMarkdown(responseText, params.subject, params.year, params.season);

  if (!examRecord.tasks || examRecord.tasks.length === 0) {
    // If no tasks were extracted from the response, check if robustJsonParse can recover it
    try {
      const recovered = robustJsonParse<any>(responseText);
      if (recovered.tasks && Array.isArray(recovered.tasks)) {
        examRecord.tasks = recovered.tasks;
      }
    } catch {
      console.warn('No structured tasks parsed from model output. Raw response:', responseText.slice(0, 500));
    }
  }

  if (params.ytlFile) {
    registerReferenceFile(params.ytlFile, { examKey: cacheKey, examId: examRecord.id });
  }

  return examRecord;
}

/**
 * Post-Exam Study Review for Incorrect or Incomplete Tasks with 24-Hour Action Plan
 */
export async function reviewMistakes(
  exam: GradedExam,
  incorrectTasks: any[]
): Promise<MistakeReviewResult> {
  const ai = getGenAI();
  const systemPrompt = getMistakeReviewSystemPrompt();

  const userPrompt = `EXAM:
Subject: ${exam.exam.subject === 'math' ? 'Long Mathematics' : 'Physics'}
Year: ${exam.exam.year} (${exam.exam.season})

The following tasks were incorrect or incomplete in this student's exam:
${JSON.stringify(incorrectTasks, null, 2)}

Provide a structured post-exam analysis containing:
1. "reviews": An array of technical reviews for each incorrect/incomplete task (taskId, studentMistake, correctSolution, underlyingSkill, conciseTakeaway).
2. "actionPlan": The strictly 24-hour Post-Exam Remediation Protocol tailored ONLY to this specific examination:
   - primaryLeak: { taskId, pointsLost, skill, briefDiagnosis }
   - tonightPhase: { timeLimitMinutes: 10, directives: [...] } (Zero heavy math, passive takeaway review, MAOL table check)
   - tomorrowPhase: { timeLimitMinutes: 30, directives: [...] } (Targeted re-solve of primary leak with reference concealed)
   - examinationRule: One precise mathematical or physical rule or constraint to prevent this error on future exams.

Tone requirement: Strictly neutral, clinical, and objective. Zero cheerleading or motivational rhetoric.
Return STRICT JSON object only.`;

  // Ordered cascade: gemini-3.8-flash -> gemini-3.7-flash -> gemini-3.6-flash -> gemini-3.5-flash
  let lastReviewError: any = null;

  for (const model of FLASH_MODEL_CASCADE) {
    try {
      console.log(`[reviewMistakes] Initiating review attempt with model: ${model}...`);
      const response = await callWithRetry(
        async () => {
          return await ai.models.generateContent({
            model,
            contents: userPrompt,
            config: {
              systemInstruction: systemPrompt,
              responseMimeType: 'application/json',
              thinkingConfig: {
                thinkingLevel: ThinkingLevel.LOW,
              },
              maxOutputTokens: 10000,
              temperature: 0.2,
            },
          });
        },
        2,
        2000,
        `reviewMistakes (${model})`
      );

      const responseText = response.text || '';
      if (responseText) {
        console.log(`[reviewMistakes] Successfully received review output from ${model}`);
        const parsed = robustJsonParse<any>(responseText);

        let reviews: MistakeReviewItem[] = [];
        let actionPlan: PostExamActionPlan | undefined = undefined;

        if (Array.isArray(parsed)) {
          reviews = parsed;
        } else if (parsed && typeof parsed === 'object') {
          if (Array.isArray(parsed.reviews)) {
            reviews = parsed.reviews;
          }
          if (parsed.actionPlan && typeof parsed.actionPlan === 'object') {
            actionPlan = parsed.actionPlan;
          }
        }

        // Construct high-integrity fallback actionPlan if model output omitted it
        if (!actionPlan && reviews.length > 0) {
          let topTask = incorrectTasks[0];
          let maxLoss = 0;
          for (const t of incorrectTasks) {
            const lost = (t.maxScore || 12) - (t.score || 0);
            if (lost > maxLoss) {
              maxLoss = lost;
              topTask = t;
            }
          }
          const topRev =
            reviews.find((r) => String(r.taskId) === String(topTask?.taskId)) || reviews[0];

          actionPlan = {
            primaryLeak: {
              taskId: String(topRev.taskId || topTask?.taskId || '1'),
              pointsLost: maxLoss > 0 ? maxLoss : 6,
              skill: topRev.underlyingSkill || 'Core examination technique',
              briefDiagnosis:
                topRev.studentMistake || 'Intermediate algebraic constraint verification omitted.',
            },
            tonightPhase: {
              timeLimitMinutes: 10,
              directives: [
                `Review the key takeaway for Task ${topRev.taskId}. Do not attempt pencil-and-paper algebra tonight.`,
                'Verify the exact location of this formula or identity in the digital MAOL table.',
                'Conclude study activities for the remainder of the evening to allow memory consolidation.',
              ],
            },
            tomorrowPhase: {
              timeLimitMinutes: 30,
              directives: [
                `Re-attempt Task ${topRev.taskId} on clean paper with the reference solution concealed.`,
                'Execute step-by-step verification at the specific algebraic step where deduction occurred.',
                'Compare final solution set directly against the 12-point YTL criterion.',
              ],
            },
            examinationRule:
              topRev.conciseTakeaway ||
              'Always state existence domain and verification criteria prior to non-reversible algebraic operations.',
          };
        }

        return {
          reviews,
          actionPlan: actionPlan || {
            primaryLeak: {
              taskId: '1',
              pointsLost: 6,
              skill: 'Examination execution',
              briefDiagnosis: 'Points lost during execution.',
            },
            tonightPhase: {
              timeLimitMinutes: 10,
              directives: ['Review takeaways and retire from study for the evening.'],
            },
            tomorrowPhase: {
              timeLimitMinutes: 30,
              directives: ['Re-attempt highest deficit task with solution covered.'],
            },
            examinationRule: 'Verify boundary conditions prior to algebraic operations.',
          },
        };
      }
    } catch (err: any) {
      lastReviewError = err;
      console.warn(
        `[reviewMistakes] Model ${model} encountered an error. Cascading to next model tier in sequence...`,
        err?.message || err
      );
    }
  }

  throw (
    lastReviewError ||
    new Error(
      'Mistake review failed across all cascading models (gemini-3.8-flash, gemini-3.7-flash, gemini-3.6-flash, gemini-3.5-flash).'
    )
  );
}

export interface NormalizeRevisionContext {
  subject?: Subject;
  taskNumberHint?: string;
  responseText: string;
  /** Known maximum for a single graded task (e.g. "7 p." read from the exam). Overrides the model's value. */
  knownMaxScore?: number;
  taskLabel?: string;
}

/**
 * Turns the model's JSON into a RevisionGradingResult: clamps scores, canonicalizes skills
 * (falling back to keyword inference) and fills defaults. Shared by PDF revision grading
 * and typed-answer grading.
 */
export function normalizeRevisionResult(parsed: any, ctx: NormalizeRevisionContext): RevisionGradingResult {
  const subject = (parsed.subject || ctx.subject || 'math') as Subject;
  const rawTasks = Array.isArray(parsed.tasks) ? parsed.tasks : [parsed];
  const enforceMax = ctx.knownMaxScore && ctx.knownMaxScore > 0 && rawTasks.length === 1 ? ctx.knownMaxScore : undefined;

  const normalizedTasks: GradedRevisionTask[] = rawTasks.map((t: any, idx: number) => {
    const taskId = String(t.taskId || ctx.taskNumberHint || `Task ${idx + 1}`);
    const maxScore = enforceMax ?? (Number(t.maxScore) || 12);
    const rawScore = Number(t.score);
    const score = Math.min(maxScore, Math.max(0, Number.isFinite(rawScore) ? rawScore : 0));
    const status = score > 0 ? 'completed' : 'incomplete';
    const result = score === maxScore ? 'correct' : score > 0 ? 'partially_correct' : 'incorrect';

    const inferredSkill = inferSkill(
      subject,
      t.taskTitle || taskId,
      t.correctApproach || '',
      `${t.whatIsCorrect} ${t.pointsLostExplanation}`
    );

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
      taskSkills = [
        {
          skill: inferredSkill,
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
      deltaVerdict: t.deltaVerdict ? String(t.deltaVerdict) : undefined,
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
    taskLabel: ctx.taskLabel || parsed.taskLabel || ctx.taskNumberHint || normalizedTasks[0]?.taskId || 'Revision Problem',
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
        taskNumberHint: params.questionId,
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

export interface GradeRevisionRequestParams {
  studentFile: UploadedFilePart;
  hvpFile?: UploadedFilePart;
  examKey?: string;
  examId?: string;
  taskNumberHint?: string;
  subject?: 'math' | 'physics';
}

/**
 * Single-Problem Revision Grader Engine
 * Evaluates redone problem(s) directly against the official YTL HVP document.
 * Leverages SHA-256 and context caching so that identical documents across tabs/views
 * reuse pre-warmed context caches with zero redundant token ingestion.
 */
export async function gradeRevisionProblem(params: GradeRevisionRequestParams): Promise<RevisionGradingResult> {
  const ai = getGenAI();

  // 1. Resolve HVP reference document from upload or active in-memory store
  let effectiveHvp = params.hvpFile;
  let hvpSha256: string | undefined;

  if (effectiveHvp) {
    hvpSha256 = registerReferenceFile(effectiveHvp, {
      examKey: params.examKey,
      examId: params.examId,
    });
  } else {
    effectiveHvp = getStoredReferenceFile({
      examKey: params.examKey,
      examId: params.examId,
    });
    if (effectiveHvp) {
      hvpSha256 = computeBufferSha256(effectiveHvp.buffer);
    }
  }

  if (!effectiveHvp && !checkHasReference({ examKey: params.examKey, examId: params.examId }).hasReference) {
    throw new Error('Official YTL Assessment Criteria (HVP) document is required. Please upload the HVP PDF or select a graded exam.');
  }

  const revisionSystemPrompt =
    'You are a strict, authoritative Finnish Matriculation Examination Senior Assessor (YTL Sensori / Tarkastaja) grading a student\'s redone revision problem in Long Mathematics (Pitkä matematiikka, MAA) or Physics (Fysiikka, FY).\n\n' +
    'The user is uploading two authoritative documents:\n' +
    '1. The official YTL Assessment Instructions & Model Answers ("Hyvän vastauksen piirteet" / HVP PDF).\n' +
    '2. The student\'s redone revision solution (PDF or image).\n\n' +
    'Your goal is to provide authoritative YTL feedback on whether the redone solution satisfies grading criteria.\n' +
    'Evaluate:\n' +
    '- Exact YTL point criteria matching for the targeted task\n' +
    '- Verification of mathematical steps, SI units, domain constraints, and justifications\n' +
    '- Points lost with clear explanation per HVP criteria\n' +
    '- Official model approach with standard solution\n' +
    'Output STRICT JSON only.';

  const userPromptText =
    `Evaluate this student's redone revision problem against the provided official YTL Assessment Criteria (Hyvän vastauksen piirteet / HVP).\n\n` +
    (params.taskNumberHint
      ? `TARGET TASK / SUBTASK: "${params.taskNumberHint}". Focus grading strictly on this specified task or subtask.\n`
      : 'TARGET TASK: Read the task/subtask number written by the student at the top of their page and find that task in the HVP.\n') +
    (params.subject
      ? `SUBJECT: ${params.subject === 'math' ? 'Long Mathematics (Pitkä matematiikka)' : 'Physics (Fysiikka)'}\n\n`
      : 'SUBJECT: Determine whether this is Long Mathematics or Physics from the HVP.\n\n') +
    'EVALUATION DIRECTIVES:\n' +
    '1. Locate Target Task in HVP: Find the matching task rubric in the HVP document and note total marks (e.g. 6p, 12p, 15p, 20p).\n' +
    '2. What is Correct: Explicitly state verified equations, calculations, and justified steps.\n' +
    '3. Deductions & Points Lost: Itemize exact point deductions per YTL rules (or state "None. Full marks awarded." if complete).\n' +
    '4. Model Approach: Provide the official HVP standard solution with concise LaTeX formulas ($...$ inline, $$...$$ display).\n' +
    '5. Canonical Tested Skills: Tag the tested skill(s) strictly using these canonical keys:\n' +
    '   - Long Math: "algebra", "functions", "calculus", "geometry", "vectors", "trigonometry", "probability", "statistics", "numerical_methods", "proof_and_reasoning", "induction"\n' +
    '   - Physics: "mechanics", "energy", "momentum", "circular_motion", "gravitation", "electricity", "magnetism", "waves", "optics", "thermodynamics", "modern_physics", "experimental_methods", "data_analysis"\n\n' +
    'RESPONSE FORMAT (STRICT JSON ONLY):\n' +
    '{\n' +
    '  "taskLabel": "Task 7.2",\n' +
    '  "subject": "math",\n' +
    '  "totalScore": 6,\n' +
    '  "maxScore": 6,\n' +
    '  "confidence": "High",\n' +
    '  "confidenceNotes": "Clear submission directly matched to HVP rubric.",\n' +
    '  "tasks": [\n' +
    '    {\n' +
    '      "taskId": "7.2",\n' +
    '      "taskTitle": "Probability complement rule",\n' +
    '      "score": 6,\n' +
    '      "maxScore": 6,\n' +
    '      "status": "completed",\n' +
    '      "result": "correct",\n' +
    '      "skills": [{ "skill": "probability", "performance": "strong" }],\n' +
    '      "whatIsCorrect": "Correctly identified complement event and computed combinatorial fraction without errors.",\n' +
    '      "pointsLostExplanation": "None. All criteria fulfilled.",\n' +
    '      "errorClassification": "None",\n' +
    '      "correctApproach": "Valitaan komplementtitapahtuma $A^c$... $$\\approx 94\\\\,\\%$$"\n' +
    '    }\n' +
    '  ]\n' +
    '}';

  // Multimodal parts
  const referenceParts: any[] = [];
  if (effectiveHvp) {
    referenceParts.push({
      inlineData: {
        data: effectiveHvp.buffer.toString('base64'),
        mimeType: effectiveHvp.mimetype || 'application/pdf',
      },
      mediaResolution: { level: 'MEDIA_RESOLUTION_MEDIUM' },
    });
  }

  const studentPart = {
    inlineData: {
      data: params.studentFile.buffer.toString('base64'),
      mimeType: params.studentFile.mimetype || 'application/pdf',
    },
    mediaResolution: { level: 'MEDIA_RESOLUTION_HIGH' },
  };

  const promptPart = {
    text: userPromptText,
  };

  let lastRevisionError: any = null;

  for (const model of REVISION_MODEL_CASCADE) {
    try {
      console.log(`[gradeRevisionProblem] Initiating revision grading attempt with model: ${model}...`);

      // Attempt context cache retrieval/creation with SHA-256 and exam key
      const cachedContentName = await getOrCreateExamContextCache(
        ai,
        model,
        {
          sha256: hvpSha256,
          examKey: params.examKey,
          examId: params.examId,
        },
        referenceParts,
        revisionSystemPrompt
      );

      const contents = cachedContentName
        ? [studentPart, promptPart]
        : referenceParts.length > 0
        ? [...referenceParts, studentPart, promptPart]
        : [studentPart, promptPart];

      const modelConfig: any = {
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.HIGH,
        },
        mediaResolution: MediaResolution.MEDIA_RESOLUTION_MEDIUM,
        maxOutputTokens: 8192,
        temperature: 0.1,
      };

      if (cachedContentName) {
        console.log(`[gradeRevisionProblem] Reusing active Gemini context cache: ${cachedContentName} (Token savings ~50k+)`);
        modelConfig.cachedContent = cachedContentName;
      } else {
        modelConfig.systemInstruction = revisionSystemPrompt;
      }

      const response = await callWithRetry(
        async () => {
          return await ai.models.generateContent({
            model,
            contents,
            config: modelConfig,
          });
        },
        2,
        2500,
        `gradeRevisionProblem (${model})`
      );

      const responseText = response?.text || '';
      if (responseText) {
        console.log(`[gradeRevisionProblem] Successfully received output from ${model}`);
        let parsed: any = null;
        try {
          parsed = robustJsonParse<any>(responseText);
        } catch (jsonErr) {
          console.warn('[gradeRevisionProblem] Failed direct JSON parse, parsing markdown fallback...', jsonErr);
        }

        if (parsed && typeof parsed === 'object') {
          return normalizeRevisionResult(parsed, {
            subject: params.subject,
            taskNumberHint: params.taskNumberHint,
            responseText,
          });
        }

        throw new Error(`Model ${model} output was not valid structured JSON. Cascading to next model...`);
      }
    } catch (err: any) {
      lastRevisionError = err;
      console.warn(
        `[gradeRevisionProblem] Model ${model} encountered an error. Cascading to next tier...`,
        err?.message || err
      );
    }
  }

  throw (
    lastRevisionError ||
    new Error(
      'Revision grading failed across all cascading models (gemini-3.7-flash, gemini-3.8-flash, gemini-3.6-flash, gemini-3.5-flash).'
    )
  );
}

export interface GenerateHintLadderParams {
  studentFile?: UploadedFilePart;
  studentText?: string;
  hvpFile?: UploadedFilePart;
  examKey?: string;
  examId?: string;
  taskLabel?: string;
  stuckContext?: string;
  subject?: 'math' | 'physics';
}

/**
 * Generates a progressive 4-tier Hint Ladder for a student stuck on an exam task.
 * Designed to prevent "solution dumping" while providing calibrated pedagogical scaffolding.
 * Leverages SHA-256 and context caching so pre-warmed exam context is reused instantly.
 */
export async function generateHintLadder(
  params: GenerateHintLadderParams
): Promise<HintLadderResult> {
  const ai = getGenAI();
  const subject = params.subject || 'math';
  const hintSystemPrompt = getHintLadderSystemPrompt(subject);

  // 1. Resolve HVP reference document from upload or active in-memory store
  let effectiveHvp = params.hvpFile;
  let hvpSha256: string | undefined;

  if (effectiveHvp) {
    hvpSha256 = registerReferenceFile(effectiveHvp, {
      examKey: params.examKey,
      examId: params.examId,
    });
  } else {
    effectiveHvp = getStoredReferenceFile({
      examKey: params.examKey,
      examId: params.examId,
    });
    if (effectiveHvp) {
      hvpSha256 = computeBufferSha256(effectiveHvp.buffer);
    }
  }

  if (!effectiveHvp && !checkHasReference({ examKey: params.examKey, examId: params.examId }).hasReference) {
    throw new Error('Official YTL Assessment Criteria (HVP) document is required to generate hints.');
  }

  let userPromptText =
    `GENERATE A PROGRESSIVE 4-TIER HINT LADDER ("Vinkkiportaat") FOR THIS PROBLEM.\n\n` +
    `CRITICAL PEDAGOGICAL OBJECTIVE:\n` +
    `The student is revising/practicing for the Finnish Matriculation Examination and hit a roadblock.\n` +
    `DO NOT dump the entire solution in earlier tiers. Calibrate each tier strictly:\n` +
    `- Tier 1: ONLY fundamental concept/theorem/rule. Zero task numbers or equations.\n` +
    `- Tier 2: Check the student's foundation up to where they stopped. Is it valid or is an earlier slip blocking them? Do not solve past their work.\n` +
    `- Tier 3: Ask a focused Socratic question that points directly at the immediate roadblock.\n` +
    `- Tier 4: Show ONLY the single immediate next intermediate equation in LaTeX, and tell them to finish from there.\n` +
    `- Full Solution: Provide the complete HVP derivation & final answer for the emergency surrender reveal.\n\n`;

  if (params.taskLabel) {
    userPromptText += `Target Task / Problem: ${params.taskLabel}\n`;
  }
  if (params.stuckContext) {
    userPromptText += `Where the student is specifically stuck: "${params.stuckContext}"\n`;
  }
  if (params.studentText && params.studentText.trim()) {
    userPromptText += `\nStudent's drafted work / notes typed directly:\n${params.studentText.trim()}\n`;
  }

  userPromptText += `\nOutput strictly the JSON schema requested without markdown code blocks.`;

  // Multimodal contents
  const referenceParts: any[] = [];
  if (effectiveHvp) {
    referenceParts.push({
      inlineData: {
        data: effectiveHvp.buffer.toString('base64'),
        mimeType: effectiveHvp.mimetype || 'application/pdf',
      },
      mediaResolution: { level: 'MEDIA_RESOLUTION_MEDIUM' },
    });
  }

  const studentParts: any[] = [];
  if (params.studentFile) {
    studentParts.push({
      inlineData: {
        data: params.studentFile.buffer.toString('base64'),
        mimeType: params.studentFile.mimetype || 'application/pdf',
      },
      mediaResolution: { level: 'MEDIA_RESOLUTION_HIGH' },
    });
  }

  const promptPart = { text: userPromptText };

  let lastHintError: any = null;

  for (const model of FLASH_MODEL_CASCADE) {
    try {
      console.log(`[generateHintLadder] Generating progressive hints with model: ${model}...`);

      const cachedContentName = await getOrCreateExamContextCache(
        ai,
        model,
        {
          sha256: hvpSha256,
          examKey: params.examKey,
          examId: params.examId,
        },
        referenceParts,
        hintSystemPrompt
      );

      const contents = cachedContentName
        ? [...studentParts, promptPart]
        : referenceParts.length > 0
        ? [...referenceParts, ...studentParts, promptPart]
        : [...studentParts, promptPart];

      const modelConfig: any = {
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.HIGH,
        },
        mediaResolution: MediaResolution.MEDIA_RESOLUTION_MEDIUM,
        maxOutputTokens: 6144,
        temperature: 0.2,
      };

      if (cachedContentName) {
        console.log(`[generateHintLadder] Reusing active Gemini context cache: ${cachedContentName} (Token savings ~50k+)`);
        modelConfig.cachedContent = cachedContentName;
      } else {
        modelConfig.systemInstruction = hintSystemPrompt;
      }

      const response = await callWithRetry(
        async () => {
          return await ai.models.generateContent({
            model,
            contents,
            config: modelConfig,
          });
        },
        2,
        2500,
        `generateHintLadder (${model})`
      );

      const responseText = response?.text || '';
      if (responseText) {
        console.log(`[generateHintLadder] Successfully received output from ${model}`);
        let parsed: any = null;
        try {
          parsed = robustJsonParse<any>(responseText);
        } catch (jsonErr) {
          console.warn('[generateHintLadder] Failed direct JSON parse, parsing markdown fallback...', jsonErr);
        }

        if (parsed && typeof parsed === 'object') {
          const hintResult: HintLadderResult = {
            id: 'hint_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
            createdAt: new Date().toISOString(),
            taskLabel: String(parsed.taskLabel || params.taskLabel || 'Problem'),
            subject: (parsed.subject || subject) as 'math' | 'physics',
            userStuckContext: params.stuckContext,
            tier1: {
              title: String(parsed.tier1?.title || 'Gentle Nudge (Suunta / Teoria)'),
              concept: String(parsed.tier1?.concept || 'Fundamental Concept'),
              nudge: String(parsed.tier1?.nudge || 'Review the core theorem or conservation law applicable to this task.'),
            },
            tier2: {
              title: String(parsed.tier2?.title || 'Sanity Check (Oman luonnoksen tarkistus)'),
              isWorkCorrectSoFar: Boolean(parsed.tier2?.isWorkCorrectSoFar ?? true),
              hasSlip: Boolean(parsed.tier2?.hasSlip ?? false),
              draftAnalysis: String(
                parsed.tier2?.draftAnalysis ||
                  (params.studentFile || params.studentText
                    ? 'Your drafted calculations up to this point are valid.'
                    : 'No drafted calculations provided to review.')
              ),
            },
            tier3: {
              title: String(parsed.tier3?.title || 'Guiding Question (Sokraattinen vinkki)'),
              guidingQuestion: String(
                parsed.tier3?.guidingQuestion ||
                  'What physical or algebraic condition must be met at the next stage of the solution?'
              ),
              thinkingFocus: String(
                parsed.tier3?.thinkingFocus ||
                  'Focus on the relationship connecting your intermediate quantity with the target variable.'
              ),
            },
            tier4: {
              title: String(parsed.tier4?.title || 'Next Step Only (Seuraava välivaihe)'),
              nextStepAction: String(
                parsed.tier4?.nextStepAction || 'Set up the next intermediate relationship.'
              ),
              nextStepFormula: String(parsed.tier4?.nextStepFormula || ''),
              encouragement: String(
                parsed.tier4?.encouragement ||
                  'Now use this intermediate step to carry through the calculation to the final answer.'
              ),
            },
            fullSolution: parsed.fullSolution
              ? {
                  finalAnswer: String(parsed.fullSolution.finalAnswer || ''),
                  keyDerivation: String(parsed.fullSolution.keyDerivation || ''),
                }
              : undefined,
          };

          return hintResult;
        }

        throw new Error(`Model ${model} output was not valid structured JSON. Cascading to next tier...`);
      }
    } catch (err: any) {
      lastHintError = err;
      console.warn(
        `[generateHintLadder] Model ${model} encountered an error. Cascading to next tier...`,
        err?.message || err
      );
    }
  }

  throw (
    lastHintError ||
    new Error(
      'Hint generation failed across all cascading models. Please verify that your API key is valid and try again.'
    )
  );
}

/**
 * Model cascade for parsing exam PDFs
 */
export const RECOMMENDER_MODEL_CASCADE = [
  'gemini-2.5-flash',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
] as const;

export const RECOMMENDER_SAFETY_SETTINGS = [
  {
    category: HarmCategory.HARM_CATEGORY_HARASSMENT,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_CIVIC_INTEGRITY,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
];

export async function parseExamPdfWithGemini(
  pdfBuffer: Buffer,
  mimeType: string = 'application/pdf',
  subjectHint?: 'math' | 'physics'
): Promise<ParsedExamMetadata> {
  const ai = getGenAI();

  const systemInstruction =
    'You are a structured, deterministic API backend assistant for an educational app. You do not engage in casual conversation. ' +
    'You strictly evaluate math and physics Finnish Matriculation Examination (YTL / Ylioppilastutkinto) PDFs to parse all possible exam tasks, ' +
    'accurately map their tested skills to canonical taxonomies, and output data in the exact requested JSON format.';

  const promptText =
    `Examine this uploaded Finnish Matriculation Examination (YTL) PDF paper.\n` +
    (subjectHint ? `Subject context: ${subjectHint === 'math' ? 'Long Mathematics (Pitkä matematiikka)' : 'Physics (Fysiikka)'}.\n` : '') +
    `Parse EVERY task/problem contained in the exam into a structured catalog.\n\n` +
    `CANONICAL SKILL KEYS TO USE:\n` +
    `- For Mathematics: ["algebra", "functions", "calculus", "geometry", "vectors", "trigonometry", "probability", "statistics", "numerical_methods", "proof_and_reasoning", "induction"]\n` +
    `- For Physics: ["mechanics", "energy", "momentum", "circular_motion", "gravitation", "electricity", "magnetism", "waves", "optics", "thermodynamics", "modern_physics", "experimental_methods", "data_analysis"]\n\n` +
    `OUTPUT FORMAT REQUIREMENTS:\n` +
    `Output strictly valid JSON with this exact structure:\n` +
    `{\n` +
    `  "examSubject": "math" | "physics",\n` +
    `  "examYear": 2024,\n` +
    `  "examSeason": "spring" | "autumn",\n` +
    `  "examTitle": "Kevät 2024 Pitkä matematiikka",\n` +
    `  "tasks": [\n` +
    `    {\n` +
    `      "taskId": "1",\n` +
    `      "taskTitle": "1. Polynomifunktion nollakohdat",\n` +
    `      "section": "A" | "B1" | "B2" | "general",\n` +
    `      "maxPoints": 12,\n` +
    `      "skills": ["algebra", "functions"],\n` +
    `      "summary": "1-2 sentence concise summary in Finnish explaining what mathematical/physical concept is tested.",\n` +
    `      "estimatedDifficulty": "standard" | "challenging" | "advanced",\n` +
    `      "taskStatementSnippet": "Short 1-sentence teaser or main question of the task."\n` +
    `    }\n` +
    `  ]\n` +
    `}\n` +
    `Do not include markdown triple-backtick formatting or conversational text. Output pure JSON only.`;

  const contents = [
    {
      inlineData: {
        data: pdfBuffer.toString('base64'),
        mimeType,
      },
    },
    { text: promptText },
  ];

  let lastError: any = null;

  for (const model of RECOMMENDER_MODEL_CASCADE) {
    try {
      console.log(`[parseExamPdfWithGemini] Parsing exam PDF with model: ${model}...`);
      const response = await callWithRetry(
        async () => {
          return await ai.models.generateContent({
            model,
            contents,
            config: {
              systemInstruction,
              thinkingConfig: {
                thinkingLevel: ThinkingLevel.HIGH,
              },
              mediaResolution: MediaResolution.MEDIA_RESOLUTION_MEDIUM,
              maxOutputTokens: 6144,
              temperature: 0.15,
              safetySettings: RECOMMENDER_SAFETY_SETTINGS,
            },
          });
        },
        2,
        2500,
        `parseExamPdfWithGemini (${model})`
      );

      const responseText = response?.text || '';
      if (responseText) {
        let cleaned = responseText.trim();
        if (cleaned.startsWith('```')) {
          cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
        }

        const parsed = JSON.parse(cleaned);
        if (parsed && Array.isArray(parsed.tasks) && parsed.tasks.length > 0) {
          const validatedTasks: ParsedExamTask[] = parsed.tasks.map((t: any, index: number) => ({
            taskId: String(t.taskId || index + 1),
            taskTitle: String(t.taskTitle || `Tehtävä ${t.taskId || index + 1}`),
            section: (['A', 'B1', 'B2'].includes(t.section) ? t.section : 'general') as any,
            maxPoints: typeof t.maxPoints === 'number' && t.maxPoints > 0 ? t.maxPoints : (parsed.examSubject === 'physics' ? 15 : 12),
            skills: Array.isArray(t.skills) && t.skills.length > 0 ? t.skills.map(String) : ['general'],
            summary: String(t.summary || 'YTL-koetehtävä.'),
            estimatedDifficulty: (['standard', 'challenging', 'advanced'].includes(t.estimatedDifficulty) ? t.estimatedDifficulty : 'standard') as any,
            taskStatementSnippet: t.taskStatementSnippet ? String(t.taskStatementSnippet) : undefined,
          }));

          const result: ParsedExamMetadata = {
            examSubject: parsed.examSubject === 'physics' ? 'physics' : 'math',
            examYear: typeof parsed.examYear === 'number' ? parsed.examYear : undefined,
            examSeason: parsed.examSeason === 'autumn' ? 'autumn' : 'spring',
            examTitle: parsed.examTitle ? String(parsed.examTitle) : undefined,
            tasks: validatedTasks,
          };

          return result;
        }

        throw new Error(`Model ${model} output was not valid structured exam JSON.`);
      }
    } catch (err: any) {
      lastError = err;
      console.warn(`[parseExamPdfWithGemini] Model ${model} error:`, err?.message || err);
    }
  }

  throw (
    lastError ||
    new Error('Exam PDF parsing failed across all models. Please ensure the PDF is a valid matriculation exam paper.')
  );
}



