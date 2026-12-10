import React, { useMemo } from 'react';
import { parseLatexSegments } from '@domain/latexSegments';
import { renderKatexHtml } from '../lib/katexHtml';

interface LatexTextProps {
  content?: string | null;
  className?: string;
  as?: 'div' | 'span' | 'p';
}

export function LatexText({ content, className = '', as: Component = 'span' }: LatexTextProps) {
  const segments = useMemo(() => parseLatexSegments(content || ''), [content]);

  if (!content) return null;

  return (
    <Component className={className}>
      {segments.map((segment, idx) => {
        if (segment.type === 'display-math') {
          const html = renderKatexHtml(segment.content, true);
          return (
            <div
              key={idx}
              className="my-2.5 overflow-x-auto text-center py-1 bg-zinc-50/50 rounded"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }

        if (segment.type === 'inline-math') {
          const html = renderKatexHtml(segment.content, false);
          return (
            <span key={idx} className="inline-block align-baseline mx-0.5" dangerouslySetInnerHTML={{ __html: html }} />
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
