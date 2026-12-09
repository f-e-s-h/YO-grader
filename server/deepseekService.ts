import type { ModelRequest } from './gradingService';

const DEEPSEEK_CHAT_URL = 'https://api.deepseek.com/chat/completions';

/** A graded answer can take minutes of reasoning; past this the request is dropped and the next model tried. */
const REQUEST_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * The DeepSeek models for one answer, in order. deepseek-v4-pro reads text only and silently
 * ignores images, so an answer with pasted screenshots goes to deepseek-flash, which can see them.
 * Text answers get deepseek-flash as their backup.
 */
export function deepSeekModelsFor(hasImages: boolean): string[] {
  return hasImages ? ['deepseek-flash'] : ['deepseek-v4-pro', 'deepseek-flash'];
}

interface DeepSeekUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  prompt_cache_hit_tokens?: number;
  completion_tokens_details?: { reasoning_tokens?: number };
}

/** Logs one request's token use to the server console. Reasoning tokens are part of the output. */
function logDeepSeekUsage(model: string, usage: DeepSeekUsage | undefined): void {
  const n = (count: number | undefined) => (count ?? 0).toLocaleString('en-US');
  console.log(
    `[DeepSeek usage] ${model}: ${n(usage?.prompt_tokens)} input (${n(usage?.prompt_cache_hit_tokens)} cached) + ` +
      `${n(usage?.completion_tokens)} output tokens (${n(usage?.completion_tokens_details?.reasoning_tokens)} reasoning)`
  );
}

/** Sends one grading request to a DeepSeek model and returns its reply text (JSON). */
export async function callDeepSeek(model: string, request: ModelRequest): Promise<string> {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) throw new Error('DEEPSEEK_API_KEY is not configured in the environment.');

  const userContent =
    request.images.length === 0
      ? request.userPrompt
      : [
          { type: 'text', text: request.userPrompt },
          ...request.images.map((img) => ({
            type: 'image_url',
            image_url: { url: `data:${img.mimeType};base64,${img.dataBase64}` },
          })),
        ];

  const response = await fetch(DEEPSEEK_CHAT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: request.systemInstruction },
        { role: 'user', content: userContent },
      ],
      response_format: { type: 'json_object' },
      reasoning_effort: 'high',
      // Reasoning counts toward this limit, so it is well above the JSON reply's own length.
      max_tokens: 32768,
      temperature: 0.1,
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  const body: any = await response.json().catch(() => null);
  if (!response.ok) {
    // The status goes in the message too: callWithRetry and the friendly error messages match on it.
    const error: any = new Error(
      `DeepSeek API error ${response.status}: ${body?.error?.message || response.statusText}`
    );
    error.status = response.status;
    throw error;
  }
  logDeepSeekUsage(model, body?.usage);
  return body?.choices?.[0]?.message?.content || '';
}
