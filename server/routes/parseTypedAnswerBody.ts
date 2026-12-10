import { SUBJECTS } from '@domain/skills';
import type { GradeTypedAnswerParams, TypedAnswerImage } from '../grading/types';

export const MAX_TYPED_ANSWER_IMAGES = 8;

function asTrimmedString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

/** Validates the request body of POST /api/grade-answer; returns the grading params or an error message for a 400. */
export function parseTypedAnswerBody(body: any): GradeTypedAnswerParams | string {
  if (!body || typeof body !== 'object') return 'Request body must be JSON.';

  const subject = body.subject;
  if (!SUBJECTS.includes(subject)) {
    return `Unsupported subject "${subject}". Supported: ${SUBJECTS.join(', ')}.`;
  }

  const answerText = asTrimmedString(body.answerText, 50_000);
  const hvpText = asTrimmedString(body.hvpText, 50_000);
  const questionId = asTrimmedString(body.questionId, 40);
  const questionText = asTrimmedString(body.questionText, 30_000);

  const rawImages: unknown[] = Array.isArray(body.answerImages) ? body.answerImages : [];
  if (rawImages.length > MAX_TYPED_ANSWER_IMAGES) {
    return `Too many images (${rawImages.length}); at most ${MAX_TYPED_ANSWER_IMAGES} are graded.`;
  }
  const answerImages: TypedAnswerImage[] = [];
  for (const img of rawImages as any[]) {
    if (!img || typeof img.dataBase64 !== 'string' || !/^image\/(png|jpeg|webp|gif)$/.test(img.mimeType)) {
      return 'Each answer image needs a mimeType (png, jpeg, webp or gif) and dataBase64.';
    }
    answerImages.push({ mimeType: img.mimeType, dataBase64: img.dataBase64 });
  }

  if (!hvpText) return 'hvpText is required: open the task\'s "Hyvän vastauksen piirteet" first.';
  if (!questionId) return 'questionId is required.';
  if (!answerText && answerImages.length === 0) return 'The answer is empty: nothing to grade.';

  const maxScore = Number(body.maxScore);
  return {
    subject,
    mathLevel: body.mathLevel === 'lyhyt' ? 'lyhyt' : body.mathLevel === 'pitka' ? 'pitka' : undefined,
    language: body.language === 'en' ? 'en' : 'fi',
    source: body.source === 'valkolakki' ? 'valkolakki' : undefined,
    examKey: asTrimmedString(body.examKey, 200) || undefined,
    examTitle: asTrimmedString(body.examTitle, 200) || undefined,
    questionId,
    questionText,
    maxScore: Number.isFinite(maxScore) && maxScore > 0 ? maxScore : undefined,
    answerText,
    answerImages,
    hvpText,
    hvpVersion: asTrimmedString(body.hvpVersion, 40) || undefined,
  };
}
