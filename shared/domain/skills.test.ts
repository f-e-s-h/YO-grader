/**
 * Snapshot of skill matching (A2): phrase → canonicalizeSkill(phrase, subject) and
 * inferSkillFromText(phrase, subject). Some rows are known to be wrong today (see S1 and S2 in
 * docs/plan/IMPROVEMENTS.md); a fix shows up as a diff in __snapshots__/skills.txt.
 */
import { test } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchSnapshot } from '../../tools/snapshot';
import { canonicalizeSkill, inferSkillFromText } from '../../src/utils/skillMapping';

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
