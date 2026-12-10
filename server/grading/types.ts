import type { MathLevel, FeedbackLanguage } from '../../prompts/loader';
import type { Subject } from '@contract/types';

export interface TypedAnswerImage {
  mimeType: string;
  dataBase64: string;
}

/** One answer to grade, as validated from the request body (see routes/parseTypedAnswerBody.ts). */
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

/** What one grading request sends to a model, whichever provider runs it. */
export interface ModelRequest {
  systemInstruction: string;
  userPrompt: string;
  images: TypedAnswerImage[];
}

export type ProviderName = 'DeepSeek' | 'Gemini';

/** One model in the cascade. `call` must stop when `signal` aborts (the grading deadline). */
export interface GradingAttempt {
  provider: ProviderName;
  model: string;
  call: (request: ModelRequest, signal: AbortSignal) => Promise<string>;
}
