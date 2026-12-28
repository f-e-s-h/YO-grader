import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DeadlineExceededError,
  GEMINI_REMOVED_MESSAGE,
  NO_API_KEY_MESSAGE,
  ProviderHttpError,
  TruncatedOutputError,
  formatFriendlyErrorMessage,
} from './errors';

test('friendly messages come from the status and provider', () => {
  assert.match(
    formatFriendlyErrorMessage(new ProviderHttpError('DeepSeek', 401, 'x')),
    /doesn't accept your API key.*localhost:3000\/#\/setup/
  );
  assert.match(formatFriendlyErrorMessage(new ProviderHttpError('DeepSeek', 402, 'x')), /balance has run out/);
  assert.match(formatFriendlyErrorMessage(Object.assign(new Error('x'), { status: 503 })), /high demand \(503\)/);
  assert.match(formatFriendlyErrorMessage(new ProviderHttpError('DeepSeek', 429, 'x')), /rate limit/);
  assert.match(
    formatFriendlyErrorMessage(new ProviderHttpError('DeepSeek', 502, 'x')),
    /temporary server error \(502\)/
  );
});

test('a message that merely contains "503" is not reported as high demand', () => {
  const err = Object.assign(new Error('Image 503 is not a valid PNG.'), { status: 400 });
  assert.equal(formatFriendlyErrorMessage(err), 'Image 503 is not a valid PNG.');
});

test('missing key, deadline and truncation have their own messages', () => {
  const noKey = formatFriendlyErrorMessage(new Error(`${NO_API_KEY_MESSAGE}.`));
  assert.match(noKey, /add your DeepSeek key on YO Grader's Setup page/);
  assert.doesNotMatch(noKey, /gemini/i);
  const geminiOnly = formatFriendlyErrorMessage(new Error(`${GEMINI_REMOVED_MESSAGE}.`));
  assert.match(geminiOnly, /no longer grades with Gemini.*Setup page/, 'T25');
  assert.match(formatFriendlyErrorMessage(new DeadlineExceededError(210_000)), /^Grading took too long/);
  assert.match(formatFriendlyErrorMessage(new TruncatedOutputError('DeepSeek', 'm')), /cut off/);
});

test('a JSON error body gives its inner message', () => {
  const err = Object.assign(new Error('{"error": {"code": 400, "message": "API key not valid."}}'), { status: 400 });
  assert.equal(formatFriendlyErrorMessage(err), 'API key not valid.');
});
