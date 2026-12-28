import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GRADING_DEADLINE_MS,
  gradeTypedAnswer,
  formatFriendlyErrorMessage,
  DeadlineExceededError,
  ProviderHttpError,
  TruncatedOutputError,
  type GradingAttempt,
  type GradeTypedAnswerParams,
} from './gradingService';

const params: GradeTypedAnswerParams = {
  subject: 'math',
  questionId: '2',
  questionText: 'Ratkaise x + 1 = 3.',
  maxScore: 6,
  answerText: 'x = 2',
  hvpText: 'x = 2, 6 p.',
};

const GRADE = JSON.stringify({ score: 6, confidence: 'High', criteriaChecklist: [] });

function attempt(provider: GradingAttempt['provider'], model: string, call: GradingAttempt['call']) {
  let calls = 0;
  const a: GradingAttempt = {
    provider,
    model,
    call: (request, signal) => {
      calls++;
      return call(request, signal);
    },
  };
  return { attempt: a, calls: () => calls };
}

/**
 * A provider that never answers until its signal aborts, like a stuck request. The long timer
 * stands in for the open socket that keeps the process alive during a real call.
 */
const hangs: GradingAttempt['call'] = (_request, signal) =>
  new Promise((_resolve, reject) => {
    const socket = setTimeout(() => reject(new Error('the signal never aborted')), 10_000);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(socket);
        reject(signal.reason);
      },
      { once: true }
    );
  });

test('L2: a truncated reply moves on to the next model without a retry', async () => {
  const first = attempt('DeepSeek', 'deepseek-v4-pro', async () => {
    throw new TruncatedOutputError('DeepSeek', 'deepseek-v4-pro');
  });
  const second = attempt('DeepSeek', 'deepseek-flash', async () => GRADE);
  const result = await gradeTypedAnswer(params, { attempts: [first.attempt, second.attempt], retryBaseDelayMs: 1 });
  assert.equal(result.totalScore, 6);
  assert.equal(first.calls(), 1);
  assert.equal(second.calls(), 1);
});

test('L2: when every model truncates, the job fails with the truncation message', async () => {
  const only = attempt('DeepSeek', 'deepseek-flash', async () => {
    throw new TruncatedOutputError('DeepSeek', 'deepseek-flash');
  });
  await assert.rejects(gradeTypedAnswer(params, { attempts: [only.attempt] }), (err) => {
    assert.ok(err instanceof TruncatedOutputError);
    assert.match(formatFriendlyErrorMessage(err), /cut off/);
    return true;
  });
});

test('L4: the deadline must stay under the extension polling timeout', () => {
  const contentTs = path.join(path.dirname(fileURLToPath(import.meta.url)), '../extension/src/content.ts');
  const match = /POLL_TIMEOUT_MS\s*=\s*([\d_\s*]+);/.exec(fs.readFileSync(contentTs, 'utf8'));
  assert.ok(match, 'POLL_TIMEOUT_MS not found in extension/src/content.ts');
  const pollTimeoutMs = match[1]
    .split('*')
    .map((n) => Number(n.replace(/[_\s]/g, '')))
    .reduce((a, b) => a * b, 1);
  assert.equal(GRADING_DEADLINE_MS, 210_000);
  assert.ok(GRADING_DEADLINE_MS < pollTimeoutMs, `${GRADING_DEADLINE_MS} ms >= ${pollTimeoutMs} ms`);
});

test('L4: every call gets an AbortSignal; at the deadline the job fails with "Grading took too long"', async () => {
  const stuck = attempt('DeepSeek', 'deepseek-v4-pro', hangs);
  const backup = attempt('DeepSeek', 'deepseek-flash', async () => GRADE);
  const started = Date.now();
  await assert.rejects(
    gradeTypedAnswer(params, { attempts: [stuck.attempt, backup.attempt], deadlineMs: 80 }),
    (err) => {
      assert.ok(err instanceof DeadlineExceededError);
      assert.match(formatFriendlyErrorMessage(err), /^Grading took too long/);
      return true;
    }
  );
  assert.ok(Date.now() - started < 2000, 'the stuck call was aborted at the deadline');
  assert.equal(backup.calls(), 0, 'no model starts after the deadline');
});

test('L4/L7: a retry wait that would pass the deadline is skipped and the next model runs', async () => {
  const busy = attempt('DeepSeek', 'deepseek-v4-pro', async () => {
    throw new ProviderHttpError('DeepSeek', 429, 'slow down', 60_000);
  });
  const backup = attempt('DeepSeek', 'deepseek-flash', async () => GRADE);
  const result = await gradeTypedAnswer(params, { attempts: [busy.attempt, backup.attempt], deadlineMs: 5000 });
  assert.equal(result.totalScore, 6);
  assert.equal(busy.calls(), 1);
});

test('L7: a 503 is retried on the same model before cascading', async () => {
  let n = 0;
  const flaky = attempt('DeepSeek', 'deepseek-v4-pro', async () => {
    if (++n === 1) throw new ProviderHttpError('DeepSeek', 503, 'busy', 1);
    return GRADE;
  });
  const result = await gradeTypedAnswer(params, { attempts: [flaky.attempt] });
  assert.equal(result.totalScore, 6);
  assert.equal(flaky.calls(), 2);
});

test("when every model fails, the last model's error is thrown", async () => {
  const pro = attempt('DeepSeek', 'deepseek-v4-pro', async () => {
    throw new ProviderHttpError('DeepSeek', 400, 'bad request');
  });
  const flash = attempt('DeepSeek', 'deepseek-flash', async () => {
    throw new ProviderHttpError('DeepSeek', 402, 'DeepSeek API error 402: Insufficient Balance');
  });
  await assert.rejects(gradeTypedAnswer(params, { attempts: [pro.attempt, flash.attempt] }), /402/);
});

test('no attempts means no API key', async () => {
  await assert.rejects(gradeTypedAnswer(params, { attempts: [] }), /No AI API key is configured/);
});

test('T3: grader names the model that succeeded and times its successful call only', async () => {
  const failing = attempt('DeepSeek', 'deepseek-v4-pro', async () => {
    throw new ProviderHttpError('DeepSeek', 400, 'bad request');
  });
  let n = 0;
  const backup = attempt('DeepSeek', 'deepseek-flash', async () => {
    // The first try waits 120 ms and fails with a 503; the retried, successful call takes ~30 ms.
    await new Promise((r) => setTimeout(r, ++n === 1 ? 120 : 30));
    if (n === 1) throw new ProviderHttpError('DeepSeek', 503, 'busy', 1);
    return GRADE;
  });
  const result = await gradeTypedAnswer(params, { attempts: [failing.attempt, backup.attempt] });
  assert.equal(result.grader?.provider, 'DeepSeek');
  assert.equal(result.grader?.model, 'deepseek-flash');
  assert.ok(result.grader!.durationMs >= 25, `durationMs ${result.grader!.durationMs}`);
  assert.ok(result.grader!.durationMs < 120, `durationMs ${result.grader!.durationMs} includes the failed try`);
});

test('T1: a graded answer carries its submission', async () => {
  const only = attempt('DeepSeek', 'deepseek-v4-pro', async () => GRADE);
  const result = await gradeTypedAnswer(params, { attempts: [only.attempt] });
  assert.equal(result.submission?.answerText, 'x = 2');
  assert.equal(result.submission?.hvpText, 'x = 2, 6 p.');
  assert.equal(result.submission?.imageCount, 0);
});

test('T25: with only a Gemini key nothing is sent, and the message says Gemini was removed', async () => {
  const realFetch = globalThis.fetch;
  const realEnv = { ...process.env };
  let requests = 0;
  delete process.env.DEEPSEEK_API_KEY;
  process.env.GEMINI_API_KEY = 'test-key';
  globalThis.fetch = (async () => {
    requests++;
    return new Response('{}');
  }) as typeof fetch;
  try {
    await assert.rejects(gradeTypedAnswer(params), (err) => {
      const message = formatFriendlyErrorMessage(err);
      assert.match(message, /no longer grades with Gemini/);
      assert.doesNotMatch(message, /test-key/);
      return true;
    });
    assert.equal(requests, 0);
  } finally {
    globalThis.fetch = realFetch;
    process.env = realEnv;
  }
});

test('T16: a grade has the tokens of the call that made it, not of one that failed', async () => {
  const usage = (outputTokens: number) => ({ inputTokens: 10, outputTokens });
  const cut = attempt('DeepSeek', 'a', async (request) => {
    request.onUsage?.(usage(999));
    throw new TruncatedOutputError('DeepSeek', 'a');
  });
  const good = attempt('DeepSeek', 'b', async (request) => {
    request.onUsage?.(usage(20));
    return GRADE;
  });
  const silent = attempt('DeepSeek', 'c', async () => GRADE);
  const graded = await gradeTypedAnswer(params, { attempts: [cut.attempt, good.attempt] });
  assert.deepEqual(graded.grader?.usage, usage(20));
  const without = await gradeTypedAnswer(params, { attempts: [cut.attempt, silent.attempt] });
  assert.ok(!('usage' in without.grader!));
});
