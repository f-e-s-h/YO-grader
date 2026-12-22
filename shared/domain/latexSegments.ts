/**
 * Splits text into plain-text and LaTeX segments. Shared by the React LatexText component
 * and the Valkolakki browser extension's result panel.
 */
export interface LatexSegment {
  type: 'text' | 'inline-math' | 'display-math';
  content: string;
}

// The unwrapped LaTeX that gets wrapped in $…$, built from named pieces (String.raw keeps the regex readable).
/** {…} with at most one level of braces inside, on one line. */
const GROUP = String.raw`\{[^{}$\n]*(?:\{[^{}$\n]*\}[^{}$\n]*)*\}`;
/** Sub- and superscripts after a macro: `_0^1`, `_{x \to 0}`, `^\infty`. */
const SCRIPTS = String.raw`(?:[_^](?:${GROUP}|\\[A-Za-z]+|[A-Za-z0-9]+))*`;
/** Ends a macro name: without it `\in` matches the start of `\int`, and `\le` the start of `\left` (S7). */
const NAME_END = '(?![A-Za-z])';
/** Macros that stand alone. `\left` and `\right` aren't here: KaTeX only accepts them as a pair. */
const SYMBOLS = 'pm|cdots|cdot|pi|geq|ge|leq|le|int|in|sum|lim|alpha|beta|gamma|theta|Delta|infty|times|approx|neq';
const WITH_ARGUMENTS = [
  String.raw`frac\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}`,
  String.raw`sqrt(?:\[[^\]]*\])?\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}`,
  String.raw`(?:mathbb|mathbf|text|vec)\{[^{}]+\}`,
].join('|');

const LEFT = String.raw`\\left${NAME_END}`;
/** `\right` and its delimiter: `)`, `.`, `\}`, `\rangle`… */
const RIGHT = String.raw`\\right *(?:\\[A-Za-z]+|\\[{}|]|[^\sA-Za-z0-9\\$])`;
const INSIDE_PAIR = String.raw`(?:(?!${LEFT}|\\right${NAME_END})[^$\n])*`;
/** `\left( … \right)` with everything between, and at most one level of pairs inside it. */
const LEFT_RIGHT = `${LEFT}${INSIDE_PAIR}(?:${LEFT}${INSIDE_PAIR}${RIGHT}${INSIDE_PAIR})*${RIGHT}`;

const BARE_MACRO = new RegExp(
  String.raw`(?:${LEFT_RIGHT}|\\(?:${WITH_ARGUMENTS}|(?:${SYMBOLS})${NAME_END}))${SCRIPTS}`,
  'g'
);

/**
 * Preprocess and parse text into segments of text, inline LaTeX, and display LaTeX.
 * Supports:
 * - $$...$$ and \[...\] for display math
 * - $...$ and \(...\) for inline math
 * - Auto-detects standalone unwrapped LaTeX macros (e.g. \frac, \sqrt, \int_0^1) and \left…\right pairs
 */
export function parseLatexSegments(rawText: string): LatexSegment[] {
  if (!rawText) return [];

  // Normalize LaTeX brackets to dollar delimiters
  let text = rawText
    .replace(/\\\[([\s\S]*?)\\\]/g, '\n\n$$$$$1$$$$\n\n')
    .replace(/\\\(([\s\S]*?)\\\)/g, '$$$1$$')
    .replace(/\*\*\$([^\$]+)\$\*\*/g, '$$$1$$'); // Clean up **$formula$** markdown wraps

  // Split by existing dollar delimiters first
  const initialParts = text.split(/(\$\$[\s\S]*?\$\$|\$[^\$\n]+?\$)/g);
  const normalizedParts: string[] = [];

  for (const part of initialParts) {
    if (part.startsWith('$')) {
      normalizedParts.push(part);
    } else {
      // In plain text chunks, wrap standalone unwrapped LaTeX macros so they render
      const wrapped = part.replace(BARE_MACRO, (match) => `$${match}$`);
      normalizedParts.push(wrapped);
    }
  }

  text = normalizedParts.join('');

  // Now split into segments
  const regex = /(\$\$[\s\S]*?\$\$|\$[^\$\n]+?\$)/g;
  const parts = text.split(regex);
  const segments: LatexSegment[] = [];

  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('$$') && part.endsWith('$$')) {
      const math = part.slice(2, -2).trim();
      if (math) {
        segments.push({ type: 'display-math', content: math });
      }
    } else if (part.startsWith('$') && part.endsWith('$')) {
      const math = part.slice(1, -1).trim();
      if (math) {
        segments.push({ type: 'inline-math', content: math });
      }
    } else {
      segments.push({ type: 'text', content: part });
    }
  }

  return segments;
}
