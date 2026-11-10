import { describe, expect, it, vi } from 'vitest';
import { getOrCreateExamContextCache } from '../server/geminiService';

describe('Gemini context cache keys', () => {
  it('does not reuse a cache created for a different system prompt (regression: hints ran under the grading prompt)', async () => {
    let n = 0;
    const create = vi.fn(async () => ({ name: `caches/${++n}` }));
    const ai = { caches: { create } } as any;
    const id = { sha256: 'abc', examKey: 'math_2025_spring' };
    const parts = [{ inlineData: { data: 'x', mimeType: 'application/pdf' } }];

    const grading = await getOrCreateExamContextCache(ai, 'gemini-test', id, parts, 'GRADING PROMPT');
    const gradingAgain = await getOrCreateExamContextCache(ai, 'gemini-test', id, parts, 'GRADING PROMPT');
    const hints = await getOrCreateExamContextCache(ai, 'gemini-test', id, parts, 'HINT PROMPT');

    expect(gradingAgain).toBe(grading);
    expect(hints).not.toBe(grading);
    expect(create).toHaveBeenCalledTimes(2);
  });
});
