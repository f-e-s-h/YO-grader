/**
 * Provider-neutral request/response types for a single model call.
 * The grading pipeline only talks to this interface, so a provider can be swapped
 * without touching prompts or scoring logic.
 */

export interface LlmImage {
  mimeType: string;
  data: Buffer;
}

export type LlmPart = { type: 'text'; text: string } | { type: 'image'; image: LlmImage };

export type ReasoningEffort = 'none' | 'low' | 'high' | 'max';

export interface LlmRequest {
  /** Short name of the call for logs, e.g. "transcribe hvp p3". */
  label: string;
  system: string;
  /**
   * User content in order. Put text that repeats between calls first: providers that cache
   * by prompt prefix (DeepSeek) then bill the repeated part at the cache-hit price.
   */
  parts: LlmPart[];
  /** Ask for a single JSON object as the reply. The prompt must also say so. */
  json?: boolean;
  reasoning?: ReasoningEffort;
  maxOutputTokens?: number;
  timeoutMs?: number;
}

export interface LlmUsage {
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  /** Estimated from the provider's published prices; not a bill. */
  estimatedCostUsd: number;
  calls: number;
}

export interface LlmResult {
  text: string;
  /** "stop" when the model finished; "length" when the output was cut off. */
  finishReason: string;
  model: string;
  usage: LlmUsage;
}

export interface LlmProvider {
  readonly name: string;
  readonly model: string;
  generate(request: LlmRequest): Promise<LlmResult>;
}

export const emptyUsage = (): LlmUsage => ({
  inputTokens: 0,
  cachedInputTokens: 0,
  outputTokens: 0,
  estimatedCostUsd: 0,
  calls: 0,
});

export function addUsage(total: LlmUsage, more: LlmUsage): LlmUsage {
  total.inputTokens += more.inputTokens;
  total.cachedInputTokens += more.cachedInputTokens;
  total.outputTokens += more.outputTokens;
  total.estimatedCostUsd = Math.round((total.estimatedCostUsd + more.estimatedCostUsd) * 1e6) / 1e6;
  total.calls += more.calls;
  return total;
}

/** An error from a provider call, with whether repeating the same request can help. */
export class LlmError extends Error {
  constructor(
    message: string,
    readonly status: number | undefined,
    readonly retryable: boolean
  ) {
    super(message);
    this.name = 'LlmError';
  }
}
