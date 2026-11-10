import * as gemini from './geminiService';
import { DeepSeekProvider, deepSeekConfigFromEnv } from './llm/deepseek';
import { LlmError, LlmProvider } from './llm/types';
import * as pipeline from './pipeline/service';
import {
  GradedExam,
  HintLadderResult,
  MistakeReviewResult,
  ParsedExamMetadata,
  RevisionGradingResult,
} from '../src/types';

/**
 * Single entry point for every AI feature. Chooses the provider from the environment:
 *
 *   LLM_PROVIDER=deepseek  structured pipeline on DeepSeek (page images -> text -> JSON grading)
 *   LLM_PROVIDER=gemini    the original Gemini pipeline (native PDF input, markdown report)
 *
 * Without LLM_PROVIDER, DeepSeek is used when DEEPSEEK_API_KEY is set, otherwise Gemini, so an
 * AI Studio deployment that only has GEMINI_API_KEY keeps working unchanged.
 */

export type ProviderName = 'deepseek' | 'gemini';
export type { UploadedFilePart } from './geminiService';
export type { PipelineHooks } from './pipeline/service';

export function activeProvider(env: NodeJS.ProcessEnv = process.env): ProviderName {
  const chosen = (env.LLM_PROVIDER || '').trim().toLowerCase();
  if (chosen === 'deepseek' || chosen === 'gemini') return chosen;
  if (chosen) {
    throw new Error(`Unknown LLM_PROVIDER "${env.LLM_PROVIDER}". Use "deepseek" or "gemini".`);
  }
  return (env.DEEPSEEK_API_KEY || '').trim() ? 'deepseek' : 'gemini';
}

let deepSeek: DeepSeekProvider | null = null;

function llm(): LlmProvider {
  if (!deepSeek) deepSeek = new DeepSeekProvider(deepSeekConfigFromEnv());
  return deepSeek;
}

const useDeepSeek = () => activeProvider() === 'deepseek';

export function gradeExam(params: gemini.GradeExamRequestParams, hooks: pipeline.PipelineHooks = {}): Promise<GradedExam> {
  return useDeepSeek() ? pipeline.gradeExam(llm(), params, hooks) : gemini.gradeExam(params);
}

export function gradeRevisionProblem(
  params: gemini.GradeRevisionRequestParams,
  hooks: pipeline.PipelineHooks = {}
): Promise<RevisionGradingResult> {
  return useDeepSeek() ? pipeline.gradeRevisionProblem(llm(), params, hooks) : gemini.gradeRevisionProblem(params);
}

export function generateHintLadder(
  params: gemini.GenerateHintLadderParams,
  hooks: pipeline.PipelineHooks = {}
): Promise<HintLadderResult> {
  return useDeepSeek() ? pipeline.generateHintLadder(llm(), params, hooks) : gemini.generateHintLadder(params);
}

export function reviewMistakes(exam: GradedExam, incorrectTasks: any[]): Promise<MistakeReviewResult> {
  return useDeepSeek() ? pipeline.reviewMistakes(llm(), exam, incorrectTasks) : gemini.reviewMistakes(exam, incorrectTasks);
}

export function parseExamPdf(
  pdfBuffer: Buffer,
  mimeType: string,
  subjectHint?: 'math' | 'physics'
): Promise<ParsedExamMetadata> {
  return useDeepSeek()
    ? pipeline.parseExamPdf(llm(), pdfBuffer, subjectHint)
    : gemini.parseExamPdfWithGemini(pdfBuffer, mimeType, subjectHint);
}

export function checkHasReference(criteria: { sha256?: string; examKey?: string; examId?: string }) {
  return useDeepSeek() ? pipeline.checkHasReference(llm(), criteria) : gemini.checkHasReference(criteria);
}

export function formatFriendlyErrorMessage(err: any): string {
  // Provider errors are already written for the user and never contain the API key.
  if (err instanceof LlmError) return err.message;
  return gemini.formatFriendlyErrorMessage(err);
}
