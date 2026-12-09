/**
 * Splits text into plain-text and LaTeX segments. Shared by the React LatexText component
 * and the Valkolakki browser extension's result panel.
 */
export interface LatexSegment {
  type: 'text' | 'inline-math' | 'display-math';
  content: string;
}

/**
 * Preprocess and parse text into segments of text, inline LaTeX, and display LaTeX.
 * Supports:
 * - $$...$$ and \[...\] for display math
 * - $...$ and \(...\) for inline math
 * - Auto-detects standalone unwrapped LaTeX macros (e.g. \frac, \sqrt, \mathbb)
 */
export function parseLatexSegments(rawText: string): LatexSegment[] {
  if (!rawText) return [];

  // Normalize LaTeX brackets to dollar delimiters
  let text = rawText
    .replace(/\\\[([\s\S]*?)\\\]/g, '\n\n$$$$$1$$$$\n\n')
    .replace(/\\\(([\s\S]*?)\\\)/g, '$$$1$$')
    .replace(/\*\*\$([^\$]+)\$\*\*/g, '$$$1$$'); // Clean up **$formula$** markdown wraps

  // Detect and wrap common unwrapped LaTeX macros that aren't already wrapped in $
  const macroRegex =
    /\\(?:frac\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}|sqrt(?:\[[^\]]*\])?\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}|mathbb\{[^{}]+\}|mathbf\{[^{}]+\}|text\{[^{}]+\}|vec\{[^{}]+\}|pm|cdot|pi|ge|le|in|alpha|beta|gamma|theta|infty|times|approx|neq)(?:_[a-zA-Z0-9]+|\^[a-zA-Z0-9]+)?/g;

  // Split by existing dollar delimiters first
  const initialParts = text.split(/(\$\$[\s\S]*?\$\$|\$[^\$\n]+?\$)/g);
  const normalizedParts: string[] = [];

  for (const part of initialParts) {
    if (part.startsWith('$')) {
      normalizedParts.push(part);
    } else {
      // In plain text chunks, wrap standalone unwrapped LaTeX macros so they render
      const wrapped = part.replace(macroRegex, (match) => `$${match}$`);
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
