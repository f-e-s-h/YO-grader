import React, { useMemo } from 'react';
import katex from 'katex';

interface LatexTextProps {
  content?: string | null;
  className?: string;
  as?: 'div' | 'span' | 'p';
}

interface Segment {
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
function parseLatexSegments(rawText: string): Segment[] {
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
  const segments: Segment[] = [];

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

/**
 * Safely renders LaTeX with KaTeX and falls back to clean raw text if parsing fails.
 */
function renderKatex(math: string, displayMode: boolean): string {
  try {
    return katex.renderToString(math, {
      displayMode,
      throwOnError: false,
      output: 'htmlAndMathml',
      strict: false,
    });
  } catch (err) {
    console.warn('KaTeX rendering error:', err);
    return `<span class="text-rose-600 font-mono">${math}</span>`;
  }
}

export function LatexText({ content, className = '', as: Component = 'span' }: LatexTextProps) {
  const segments = useMemo(() => parseLatexSegments(content || ''), [content]);

  if (!content) return null;

  return (
    <Component className={className}>
      {segments.map((segment, idx) => {
        if (segment.type === 'display-math') {
          const html = renderKatex(segment.content, true);
          return (
            <div
              key={idx}
              className="my-2.5 overflow-x-auto text-center py-1 bg-zinc-50/50 rounded"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }

        if (segment.type === 'inline-math') {
          const html = renderKatex(segment.content, false);
          return (
            <span
              key={idx}
              className="inline-block align-baseline mx-0.5"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }

        // Standard text: preserve newlines
        const lines = segment.content.split('\n');
        return (
          <React.Fragment key={idx}>
            {lines.map((line, lineIdx) => (
              <React.Fragment key={lineIdx}>
                {line}
                {lineIdx < lines.length - 1 && <br />}
              </React.Fragment>
            ))}
          </React.Fragment>
        );
      })}
    </Component>
  );
}
