import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml } from './escapeHtml';
import { renderKatexHtml } from './katexHtml';

test('escapeHtml escapes the five HTML special characters', () => {
  assert.equal(
    escapeHtml(`<img src=x onerror="alert('x')">&`),
    '&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt;&amp;'
  );
  assert.equal(escapeHtml('x^2 + 1'), 'x^2 + 1');
});

test('renderKatexHtml: the fallback for a KaTeX error is escaped (U6)', () => {
  const throwing = () => {
    throw new Error('boom');
  };
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    const html = renderKatexHtml('<img src=x onerror=alert(1)>', false, throwing);
    assert.ok(!html.includes('<img'), html);
    assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'), html);
  } finally {
    console.warn = originalWarn;
  }
});

test('renderKatexHtml renders normal math with KaTeX', () => {
  assert.match(renderKatexHtml('x^2', false), /class="katex"/);
});
