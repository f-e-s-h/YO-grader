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

test('drops empty math and keeps a lone dollar as text', () => {
  assert.deepEqual(parseLatexSegments('a $$ $$ b'), [
    { type: 'text', content: 'a ' },
    { type: 'text', content: ' b' },
  ]);
  assert.deepEqual(parseLatexSegments('maksaa 5 $'), [{ type: 'text', content: 'maksaa 5 $' }]);
});
