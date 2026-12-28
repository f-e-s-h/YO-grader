/**
 * Node tests for T5 (restore.ts and the by-task entry of ALLOWED_API_PATH), T3/T8 helpers in panel.ts, and L6
 * (the manifest key gives the extension ID that README.md documents).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALLOWED_API_PATH } from '../src/messages';
import { byTaskPath, isStale, revisionFromByTask, skippedImages } from '../src/restore';
import { hasAnswer } from '../src/extract';
import { MAX_IMAGES } from '../src/images';
import type { RevisionGradingResult } from '@contract/types';

const here = path.dirname(fileURLToPath(import.meta.url));

/** The ID README.md documents and EXTENSION_ID in .env must hold. */
const PINNED_ID = 'oogelnpgkehpmjjmddlbbibeknfimnoh';

const revision = (submission?: RevisionGradingResult['submission']) =>
  ({
    id: 'r1',
    taskLabel: '2.1',
    totalScore: 7,
    maxScore: 10,
    confidence: 'High',
    tasks: [{ taskId: '2.1' }],
    ...(submission ? { submission } : {}),
  }) as unknown as RevisionGradingResult;

test('T5: byTaskPath is allowed by ALLOWED_API_PATH, with any characters URL-encoded', () => {
  const plain = byTaskPath('valkolakki:kemia/kevat-2025', '2.1');
  assert.equal(plain, '/api/revisions/by-task?examKey=valkolakki%3Akemia%2Fkevat-2025&questionId=2.1');
  assert.ok(ALLOWED_API_PATH.test(plain));
  // & # ? and spaces in a value stay inside that value.
  const odd = byTaskPath('a&b=c#d e?', 'x&y');
  assert.ok(ALLOWED_API_PATH.test(odd), odd);
  assert.equal(new URL(odd, 'http://localhost').searchParams.get('examKey'), 'a&b=c#d e?');
});

test('T5: ALLOWED_API_PATH still allows the old paths and nothing else', () => {
  for (const ok of ['/api/grade-answer', '/api/grade-answer/status/job-1', '/api/health'])
    assert.ok(ALLOWED_API_PATH.test(ok), ok);
  for (const bad of [
    '/api/revisions',
    '/api/revisions/by-task',
    '/api/revisions/by-task?examKey=a',
    '/api/revisions/by-task?examKey=a&questionId=b&extra=1',
    '/api/revisions/by-task?examKey=a&questionId=b#x',
    '/api/revisions/by-task?questionId=b&examKey=a',
    '/api/revisions/r1',
    '/api/export',
    '/api/health?x=1',
  ])
    assert.equal(ALLOWED_API_PATH.test(bad), false, bad);
});

test('T5: isStale compares the saved answer with the one on the page', () => {
  const saved = revision({ answerText: 'x = 2', questionText: 'q', hvpText: 'h', hvpVersion: 'v1', imageCount: 1 });
  assert.equal(isStale(saved, { answerText: '  x = 2\n', imageCount: 1, hvpVersion: 'v1' }), false);
  assert.equal(isStale(saved, { answerText: 'x = 3', imageCount: 1, hvpVersion: 'v1' }), true);
  assert.equal(isStale(saved, { answerText: 'x = 2', imageCount: 0, hvpVersion: 'v1' }), true);
  assert.equal(isStale(saved, { answerText: 'x = 2', imageCount: 1, hvpVersion: 'v2' }), true);
  assert.equal(isStale(saved, { answerText: 'x = 2', imageCount: 1 }), false, 'no HVP version on the page');
  // A grade from before contract 0.2.0 can't be compared: shown as stale.
  assert.equal(isStale(revision(), { answerText: 'x = 2', imageCount: 1 }), true);
});

test('T5: an answer with more screenshots than are ever sent is not stale for that reason', () => {
  // The server counts the images it received, and the extension sends at most MAX_IMAGES.
  const sub = { answerText: 'x = 2', questionText: 'q', hvpText: 'h', imageCount: MAX_IMAGES };
  assert.equal(isStale(revision(sub), { answerText: 'x = 2', imageCount: MAX_IMAGES + 3 }), false);
  assert.equal(isStale(revision(sub), { answerText: 'x = 2', imageCount: MAX_IMAGES - 1 }), true);
});

test('E4: a screenshot left out when the answer was sent does not make the grade stale', () => {
  const marks = (n: number) => Array.from({ length: n }, (_, i) => `[kuva ${i + 1}]`).join(' ');
  const graded = (images: number, sent: number) =>
    revision({ answerText: `x = 2 ${marks(images)}`, questionText: 'q', hvpText: 'h', imageCount: sent });
  const page = (images: number) => ({ answerText: `x = 2 ${marks(images)}`, imageCount: images });

  assert.equal(skippedImages(graded(3, 2)), 1);
  assert.equal(isStale(graded(3, 2), page(3)), false);
  // One of the first MAX_IMAGES failed and two more were over the limit.
  assert.equal(skippedImages(graded(MAX_IMAGES + 2, MAX_IMAGES - 1)), 3);
  assert.equal(isStale(graded(MAX_IMAGES + 2, MAX_IMAGES - 1), page(MAX_IMAGES + 2)), false);
  // A screenshot added or removed since is still a change.
  assert.equal(isStale(graded(3, 2), page(2)), true);
  assert.equal(isStale(graded(3, 2), page(4)), true);

  assert.equal(skippedImages(graded(2, 2)), 0);
  assert.equal(skippedImages(graded(0, 0)), 0);
  assert.equal(skippedImages(revision()), 0, 'a grade from before contract 0.2.0');
});

test('T5: revisionFromByTask accepts only a successful answer with a grade', () => {
  const r = revision();
  assert.equal(revisionFromByTask({ success: true, revision: r }), r);
  assert.equal(revisionFromByTask({ success: false, error: 'No saved grade for this task.' }), null);
  assert.equal(revisionFromByTask({ success: true }), null);
  assert.equal(revisionFromByTask({ success: true, revision: { id: 'x' } }), null);
  assert.equal(revisionFromByTask(null), null);
  assert.equal(revisionFromByTask('oops'), null);
});

test('L6: the manifest key pins the extension ID that README.md documents', () => {
  const manifest = JSON.parse(readFileSync(path.join(here, '../manifest.json'), 'utf8'));
  assert.equal(typeof manifest.key, 'string');
  // Chrome's ID: SHA-256 of the DER public key, first 32 hex digits, 0-f mapped to a-p.
  const der = Buffer.from(manifest.key, 'base64');
  const hex = createHash('sha256').update(der).digest('hex').slice(0, 32);
  const id = [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
  assert.equal(id, PINNED_ID);
  // Only a public key belongs in the repository.
  assert.doesNotMatch(manifest.key, /PRIVATE/);
  assert.equal(der.length, 294, 'a 2048-bit RSA SubjectPublicKeyInfo');
  const readme = readFileSync(path.join(here, '../README.md'), 'utf8');
  assert.ok(readme.includes(`The card shows the ID \`${id}\``), 'README.md says which ID chrome://extensions shows');
  assert.doesNotMatch(readme, /EXTENSION_ID=/, 'U10: nobody has to copy the ID into .env');
});

test('X7: a task with several fields counts as answered only when one of them is', () => {
  const answered = (answerText: string, imageSrcs: string[] = []) => hasAnswer({ answerText, imageSrcs });
  assert.equal(answered(' \n'), false);
  assert.equal(answered('x = 2'), true);
  assert.equal(answered('[3.1]\n(tyhjä)\n\n[3.2]\n(tyhjä)'), false);
  assert.equal(answered('[3.1]\n(tyhjä)\n\n[3.2]\n4 m/s'), true);
  assert.equal(answered('[1, 2]\non väli'), true);
  assert.equal(answered('', ['kuva.png']), true);
});
