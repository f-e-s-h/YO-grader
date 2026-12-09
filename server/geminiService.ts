import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { ModelRequest } from './gradingService';

/** Models tried in order: when one is unavailable, grading falls back to the next. */
export const GEMINI_MODELS = ['gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash'] as const;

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

/** Sends one grading request to a Gemini model and returns its reply text (JSON). */
export async function callGemini(model: string, request: ModelRequest): Promise<string> {
  const response = await getGenAI().models.generateContent({
    model,
    contents: [
      { text: request.userPrompt },
      ...request.images.map((img) => ({
        inlineData: { data: img.dataBase64, mimeType: img.mimeType },
        mediaResolution: { level: 'MEDIA_RESOLUTION_HIGH' },
      })),
    ] as any[],
    config: {
      systemInstruction: request.systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
      responseMimeType: 'application/json',
      maxOutputTokens: 8192,
      temperature: 0.1,
    },
  });
  logGeminiUsage(model, response.usageMetadata);
  return response?.text || '';
}
