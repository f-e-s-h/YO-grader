/** parseLatexSegments (S6): its behavior is pinned here, since the app and extension still use it in Round 1. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseLatexSegments } from './latexSegments';

test('splits text, inline math and display math', () => {
  assert.deepEqual(parseLatexSegments(''), []);
  assert.deepEqual(parseLatexSegments('plain text'), [{ type: 'text', content: 'plain text' }]);
  assert.deepEqual(parseLatexSegments('Olkoon $x^2 = 4$, joten\n$$ x = \\pm 2 $$\nloppu'), [
    { type: 'text', content: 'Olkoon ' },
    { type: 'inline-math', content: 'x^2 = 4' },
    { type: 'text', content: ', joten\n' },
    { type: 'display-math', content: 'x = \\pm 2' },
    { type: 'text', content: '\nloppu' },
  ]);
});

test('normalizes \\(…\\) and \\[…\\] to dollar math', () => {
  assert.deepEqual(parseLatexSegments('a \\(b\\) c'), [
    { type: 'text', content: 'a ' },
    { type: 'inline-math', content: 'b' },
    { type: 'text', content: ' c' },
  ]);
  assert.deepEqual(parseLatexSegments('\\[E = mc^2\\]'), [
    { type: 'text', content: '\n\n' },
    { type: 'display-math', content: 'E = mc^2' },
    { type: 'text', content: '\n\n' },
  ]);
});

test('unwraps **$…$** and wraps bare LaTeX macros', () => {
  assert.deepEqual(parseLatexSegments('**$v_0$**'), [{ type: 'inline-math', content: 'v_0' }]);
  assert.deepEqual(parseLatexSegments('puolet eli \\frac{1}{2} kaikista'), [
    { type: 'text', content: 'puolet eli ' },
    { type: 'inline-math', content: '\\frac{1}{2}' },
    { type: 'text', content: ' kaikista' },
  ]);
  // A macro already inside math is left alone.
  assert.deepEqual(parseLatexSegments('$\\frac{a}{b}$'), [{ type: 'inline-math', content: '\\frac{a}{b}' }]);
});

/** "a $b$ c" for text and inline math, so a table of cases stays readable. */
const wrapped = (text: string) =>
  parseLatexSegments(text)
    .map((s) => (s.type === 'text' ? s.content : `$${s.content}$`))
    .join('');

test('never cuts a macro name in half (S7)', () => {
  const cases: [string, string][] = [
    ['\\int_0^1 x dx', '$\\int_0^1$ x dx'],
    ['x \\leq 3', 'x $\\leq$ 3'],
    ['\\infty', '$\\infty$'],
    ['\\left( x \\right)', '$\\left( x \\right)$'],
    ['a \\cdots b', 'a $\\cdots$ b'],
    // The other added macros, and the short names that are prefixes of longer ones.
    ['x \\geq 3, x \\neq 4', 'x $\\geq$ 3, x $\\neq$ 4'],
    ['x \\le 3, x \\ge 2, x \\in A, a \\cdot b', 'x $\\le$ 3, x $\\ge$ 2, x $\\in$ A, a $\\cdot$ b'],
    ['\\Delta t = 2\\pi', '$\\Delta$ t = 2$\\pi$'],
    // A macro that isn't in the list stays whole, as text.
    ['\\pitchfork \\leftarrow \\inf', '\\pitchfork \\leftarrow \\inf'],
  ];
  for (const [input, expected] of cases) assert.equal(wrapped(input), expected, input);
});

test('keeps the scripts of a bare macro with it (S7)', () => {
  const cases: [string, string][] = [
    ['\\sum_{i=1}^{n} i', '$\\sum_{i=1}^{n}$ i'],
    ['\\lim_{x \\to 0} f(x)', '$\\lim_{x \\to 0}$ f(x)'],
    ['\\int_0^\\infty f', '$\\int_0^\\infty$ f'],
    ['\\sum_{k_{1}} k', '$\\sum_{k_{1}}$ k'],
    ['\\alpha_1 ja \\theta^2', '$\\alpha_1$ ja $\\theta^2$'],
  ];
  for (const [input, expected] of cases) assert.equal(wrapped(input), expected, input);
});

test('wraps a \\left…\\right pair as one segment, and an unpaired one not at all (S7)', () => {
  const cases: [string, string][] = [
    ['eli \\left(\\frac{1}{2}\\right)^2 = \\frac{1}{4}', 'eli $\\left(\\frac{1}{2}\\right)^2$ = $\\frac{1}{4}$'],
    ['\\left[ \\left( a \\right) b \\right] c', '$\\left[ \\left( a \\right) b \\right]$ c'],
    ['\\left\\{ x \\right\\} ja \\left. x \\right|_0^1', '$\\left\\{ x \\right\\}$ ja $\\left. x \\right|_0^1$'],
    ['\\left( x \\leq 3', '\\left( x $\\leq$ 3'],
    ['x \\right)', 'x \\right)'],
  ];
  for (const [input, expected] of cases) assert.equal(wrapped(input), expected, input);
});

test('drops empty math and keeps a lone dollar as text', () => {
  assert.deepEqual(parseLatexSegments('a $$ $$ b'), [
    { type: 'text', content: 'a ' },
    { type: 'text', content: ' b' },
  ]);
  assert.deepEqual(parseLatexSegments('maksaa 5 $'), [{ type: 'text', content: 'maksaa 5 $' }]);
});
