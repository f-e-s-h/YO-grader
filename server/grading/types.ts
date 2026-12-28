import type { MathLevel, FeedbackLanguage } from '../../prompts/loader';
import type { GraderUsage, Subject } from '@contract/types';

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
  /** T28: answer without the model's reasoning step: seconds instead of minutes. Not for grading. */
  quick?: boolean;
  /** T16: called with the tokens a reply used, before its text is returned. */
  onUsage?: (usage: GraderUsage) => void;
}

export type ProviderName = 'DeepSeek';

/** One model in the cascade. `call` must stop when `signal` aborts (the grading deadline). */
export interface GradingAttempt {
  provider: ProviderName;
  model: string;
  call: (request: ModelRequest, signal: AbortSignal) => Promise<string>;
}
