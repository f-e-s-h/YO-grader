/**
 * Snapshot of skill matching (A2): phrase → canonicalizeSkill(phrase, subject) and
 * inferSkillFromText(phrase, subject). A change in matching shows up as a diff in
 * __snapshots__/skills.txt (the S1 and S2 fixes changed it in Round 1). Below the snapshot, the
 * S1/S2 cases are asserted one by one, with negative cases for stems inside other words.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchSnapshot } from '../../tools/snapshot';
import {
  SKILLS_BY_SUBJECT,
  SKILL_LABELS,
  SUBJECTS,
  canonicalizeSkill,
  inferSkillFromText,
  resolveTaskSkills,
  skillLabel,
} from './skills';

type Subject = 'math' | 'physics' | 'chemistry';

const snapshots = path.join(path.dirname(fileURLToPath(import.meta.url)), '__snapshots__');

const ROWS: [string, Subject | undefined][] = [
  // math
  ['Derivaatta ja ääriarvo', 'math'],
  ['integraalin laskeminen', 'math'],
  ['trigonometriset yhtälöt', 'math'],
  ['calculus', 'math'],
  ['Mathematical induction', 'math'],
  ['induktiotodistus', 'math'],
  ['epäsuora todistus', 'math'],
  ['vektorit', 'math'],
  ['Dot product', 'math'],
  ['todennäköisyys', 'math'],
  ['binomijakauma', 'math'],
  ['keskihajonta', 'math'],
  ['ympyrän geometria', 'math'],
  ['Newtonin menetelmä', 'math'],
  ['käänteisfunktio', 'math'],
  ['logaritmiyhtälö', 'math'],
  ['raja-arvo', 'math'],
  ['differential equations', 'math'],
  // physics
  ['ympyräliikkeen keskihakukiihtyvyys', 'physics'],
  ['electromagnetic induction', 'physics'],
  ['differential equations', 'physics'],
  ['algebraic manipulation', 'physics'],
  ['Kirchhoffin lait', 'physics'],
  ['sähkömagneettinen induktio', 'physics'],
  ['valosähköinen ilmiö', 'physics'],
  ['puoliintumisaika', 'physics'],
  ['liikemäärän säilyminen', 'physics'],
  ['kimmoton törmäys', 'physics'],
  ['lämpöoppi', 'physics'],
  ['linssin polttoväli', 'physics'],
  ['seisova aalto', 'physics'],
  ['satelliitin rata', 'physics'],
  ['mittausepävarmuus', 'physics'],
  ['kuvaajan sovitus', 'physics'],
  ['Newtonin lait', 'physics'],
  // chemistry
  ['pH ja puskuriliuos', 'chemistry'],
  ['hapetus-pelkistysreaktio', 'chemistry'],
  ['Le Chatelier', 'chemistry'],
  ['reaktioentalpia', 'chemistry'],
  ['esterin rakennekaava', 'chemistry'],
  ['ainemäärä ja moolimassa', 'chemistry'],
  ['vetysidos', 'chemistry'],
  ['elektronirakenne', 'chemistry'],
  ['kromatografia', 'chemistry'],
  ['algebra', 'chemistry'],
  // no subject (canonicalizeSkill only)
  ['stoichiometry', undefined],
  ['optiikka', undefined],
  ['derivative', undefined],
  ['', undefined],
];

test('skill matching table', () => {
  const lines = ['phrase | subject | canonicalizeSkill | inferSkillFromText'];
  for (const [phrase, subject] of ROWS) {
    const canonical = canonicalizeSkill(phrase, subject);
    const inferred = subject ? inferSkillFromText(phrase, subject) : '-';
    lines.push(`${JSON.stringify(phrase)} | ${subject ?? '-'} | ${canonical ?? 'null'} | ${inferred}`);
  }
  matchSnapshot(path.join(snapshots, 'skills.txt'), lines.join('\n') + '\n');
});

// S1: Finnish stems match inflected words; common words don't match too eagerly.
const INFERENCE_CASES: [string, Subject, string][] = [
  ['Derivaatta ja ääriarvo', 'math', 'calculus'],
  ['integraalin laskeminen', 'math', 'calculus'],
  ['trigonometriset yhtälöt', 'math', 'trigonometry'],
  ['ympyräliikkeen keskihakukiihtyvyys', 'physics', 'circular_motion'],
  ['**Derivaatta:** lasketaan f:n derivaatta', 'math', 'calculus'],
  ['kosinin arvo', 'math', 'trigonometry'],
  ['sinin kuvaaja', 'math', 'trigonometry'],
  ['seisovan aallon solmukohdat', 'physics', 'waves'],
  ['muuntajan jännite', 'physics', 'magnetism'],
  ['sähkövirran suuruus', 'physics', 'electricity'],
  ['moottorin teho', 'physics', 'energy'],
];

// Words that contain a skill stem but are not about that skill: inference falls to the default.
const NEGATIVE_CASES: [string, Subject, string][] = [
  ['sininen pallo', 'math', 'geometry'], // "sini" (sine) vs "sininen" (blue)
  ['vastaus on todennäköisesti oikein', 'math', 'algebra'], // "probably", not probability
  ['jatkuvasti kasvava lukujono', 'math', 'algebra'], // "continuously", not continuity
  ['the difference of two squares', 'math', 'algebra'], // "difference", not differentiation
  ['funktiosi arvot', 'math', 'algebra'], // "sini" inside a word
  ['laskettu tehokkaasti', 'physics', 'mechanics'], // "efficiently", not power
  ['currently correct', 'physics', 'mechanics'], // "currently", not current
];

test('inferSkillFromText matches inflected Finnish words (S1)', () => {
  for (const [text, subject, expected] of INFERENCE_CASES) {
    assert.equal(inferSkillFromText(text, subject), expected, `${subject}: ${text}`);
  }
});

test('inferSkillFromText does not match stems inside other words (S1)', () => {
  for (const [text, subject, expected] of NEGATIVE_CASES) {
    assert.equal(inferSkillFromText(text, subject), expected, `${subject}: ${text}`);
  }
});

test('canonicalizeSkill returns only the subject’s own skills (S2)', () => {
  assert.equal(canonicalizeSkill('electromagnetic induction', 'physics'), 'magnetism');
  assert.equal(canonicalizeSkill('sähkömagneettinen induktio', 'physics'), 'magnetism');
  assert.equal(canonicalizeSkill('valosähköinen ilmiö', 'physics'), 'modern_physics');
  assert.equal(canonicalizeSkill('ympyräliikkeen keskihakukiihtyvyys', 'physics'), 'circular_motion');
  assert.equal(canonicalizeSkill('differential equations', 'physics'), null);
  assert.equal(canonicalizeSkill('algebraic manipulation', 'physics'), null);
  assert.equal(canonicalizeSkill('induction', 'math'), 'induction');
  assert.equal(canonicalizeSkill('induction', 'physics'), 'magnetism');
  assert.equal(canonicalizeSkill('power', 'math'), 'algebra');
  assert.equal(canonicalizeSkill('power', 'physics'), 'energy');
  assert.equal(canonicalizeSkill('optiikka', 'math'), null);

  const phrases = ROWS.map(([phrase]) => phrase).concat(['electric field', 'thermal expansion', 'vektori']);
  for (const subject of SUBJECTS) {
    for (const phrase of phrases) {
      const skill = canonicalizeSkill(phrase, subject);
      assert.ok(skill === null || SKILLS_BY_SUBJECT[subject].includes(skill), `${subject}: ${phrase} → ${skill}`);
    }
  }
});

test('resolveTaskSkills falls back to inference when no tag maps (S2)', () => {
  const task = { taskTitle: 'Induktiolaki', whatIsCorrect: '', correctApproach: '' };
  assert.deepEqual(
    resolveTaskSkills([{ skill: 'differential equations', performance: 'weak' }], task, 'physics', 'adequate'),
    [{ skill: 'magnetism', performance: 'adequate' }]
  );
  assert.deepEqual(resolveTaskSkills([], { ...task, taskTitle: 'Derivaatan nollakohdat' }, 'math', 'strong'), [
    { skill: 'calculus', performance: 'strong' },
  ]);
  assert.deepEqual(
    resolveTaskSkills(
      [
        'electromagnetic induction',
        { skill: 'magnetism', performance: 'strong' },
        { skill: 'kirchhoff', performance: 'x' },
      ],
      task,
      'physics',
      'weak'
    ),
    [
      { skill: 'magnetism', performance: 'weak' },
      { skill: 'electricity', performance: 'weak' },
    ]
  );
});

test('resolveTaskSkills keeps the weakest performance of a repeated tag (S12)', () => {
  const task = { taskTitle: 'Induktiolaki', whatIsCorrect: '', correctApproach: '' };
  const resolve = (tags: unknown[], fallback: 'strong' | 'adequate' | 'weak' = 'strong') =>
    resolveTaskSkills(tags, task, 'physics', fallback);

  assert.deepEqual(
    resolve([
      { skill: 'magnetism', performance: 'strong' },
      { skill: 'optics', performance: 'adequate' },
      { skill: 'electromagnetic induction', performance: 'weak' },
      { skill: 'magnetism', performance: 'adequate' },
      { skill: 'optics', performance: 'strong' },
    ]),
    [
      { skill: 'magnetism', performance: 'weak' },
      { skill: 'optics', performance: 'adequate' },
    ]
  );
  // A tag without a performance counts with the fallback, as in grading.
  assert.deepEqual(resolve([{ skill: 'optics', performance: 'strong' }, 'optics'], 'adequate'), [
    { skill: 'optics', performance: 'adequate' },
  ]);
});

test('skillLabel has a Finnish and an English label for every skill (S10)', () => {
  for (const subject of SUBJECTS) {
    for (const key of SKILLS_BY_SUBJECT[subject]) {
      const [fi, en] = [skillLabel(key, 'fi'), skillLabel(key, 'en')];
      for (const label of [fi, en]) {
        assert.ok(label.trim() && label !== key, `${subject}: ${key} has no label`);
        assert.doesNotMatch(label, /[()_]/, `${subject}: ${key} is not a one-language label`);
      }
      assert.equal(SKILL_LABELS[key], `${en} (${fi})`);
    }
  }
  assert.equal(skillLabel('calculus', 'fi'), 'Differentiaali- ja integraalilaskenta');
  assert.equal(skillLabel('calculus', 'en'), 'Calculus');
  assert.equal(skillLabel('data_analysis', 'fi'), 'Mittausdatan käsittely & sovitukset');
  assert.equal(skillLabel('unknown_skill', 'fi'), 'unknown_skill');
});
