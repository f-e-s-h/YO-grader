/** Node tests for the pure screenshot size and quality decisions (E3). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_LONG_SIDE,
  MIN_LONG_SIDE,
  MIN_QUALITY,
  START_QUALITY,
  TARGET_BYTES,
  EncodeAttempt,
  canSendAsIs,
  firstAttempt,
  fitWithin,
  nextAttempt,
} from '../src/imagePlan';

const MB = 1024 * 1024;

test('fitWithin caps the long side at 1600 px and keeps the aspect ratio', () => {
  assert.deepEqual(fitWithin(3200, 1800), { width: 1600, height: 900 });
  assert.deepEqual(fitWithin(1000, 4000), { width: 400, height: 1600 });
  assert.deepEqual(fitWithin(1600, 1200), { width: 1600, height: 1200 });
  // Never upscales.
  assert.deepEqual(fitWithin(800, 600), { width: 800, height: 600 });
  // Extreme aspect ratios keep at least one pixel.
  assert.deepEqual(fitWithin(100000, 10), { width: 1600, height: 1 });
  assert.deepEqual(fitWithin(0, 0), { width: 0, height: 0 });
  assert.deepEqual(fitWithin(3000, 1500, 1000), { width: 1000, height: 500 });
});

test('canSendAsIs keeps small screenshots untouched and re-encodes the rest', () => {
  assert.equal(canSendAsIs(1200, 800, 400 * 1024, 'image/png'), true);
  assert.equal(canSendAsIs(1600, 1600, TARGET_BYTES, 'image/jpeg'), true);
  assert.equal(canSendAsIs(1601, 800, 400 * 1024, 'image/png'), false, 'too wide');
  assert.equal(canSendAsIs(1200, 800, 2 * MB, 'image/png'), false, 'too many bytes');
  assert.equal(canSendAsIs(1200, 800, 100 * 1024, 'image/gif'), false, 'GIFs are re-encoded');
  assert.equal(canSendAsIs(1200, 800, 0, 'image/png'), false);
});

test('firstAttempt starts at the capped size and the start quality', () => {
  assert.deepEqual(firstAttempt(4000, 3000), { width: 1600, height: 1200, quality: START_QUALITY });
});

test('nextAttempt keeps a result that fits', () => {
  const attempt: EncodeAttempt = { width: 1600, height: 1200, quality: 0.85 };
  assert.equal(nextAttempt(attempt, TARGET_BYTES), null);
  assert.equal(nextAttempt(attempt, 200 * 1024), null);
});

test('nextAttempt lowers the quality first, then the size, then gives up', () => {
  let attempt: EncodeAttempt = firstAttempt(4000, 3000);
  const qualities: number[] = [attempt.quality];
  // Pretend every encode is too big.
  for (;;) {
    const next = nextAttempt(attempt, 5 * MB);
    if (next === 'give-up') break;
    assert.notEqual(next, null);
    const n = next as EncodeAttempt;
    if (n.width === attempt.width) {
      assert.ok(n.quality < attempt.quality, 'quality goes down while the size stays');
    } else {
      assert.ok(n.width < attempt.width && n.height < attempt.height, 'then the size goes down');
      assert.equal(n.quality, MIN_QUALITY);
      // Aspect ratio stays 4:3 (within rounding).
      assert.ok(Math.abs(n.width / n.height - 4 / 3) < 0.01);
    }
    assert.ok(n.quality >= MIN_QUALITY - 1e-9);
    assert.ok(Math.max(n.width, n.height) >= MIN_LONG_SIDE);
    assert.ok(Math.max(n.width, n.height) <= MAX_LONG_SIDE);
    qualities.push(n.quality);
    attempt = n;
  }
  assert.deepEqual(qualities.slice(0, 5), [0.85, 0.75, 0.65, 0.55, 0.45]);
  // It ends after a bounded number of tries, at a size just above the floor.
  assert.ok(qualities.length < 15, `${qualities.length} tries`);
  assert.ok(Math.floor(Math.max(attempt.width, attempt.height) * 0.8) < MIN_LONG_SIDE);
});
