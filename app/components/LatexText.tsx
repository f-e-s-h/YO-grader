import React, { ReactNode, useMemo } from 'react';
import { parseLatexSegments } from '@domain/latexSegments';
import { parseRichText, RichBlock, RichInline } from '@domain/richText';
import { renderKatexHtml } from '../lib/katexHtml';

interface LatexTextProps {
  content?: string | null;
  className?: string;
  as?: 'div' | 'span' | 'p';
  /**
   * true (the default): model feedback as rich text (T6): **bold**, *italics*, lists and paragraphs, with math.
   * false: only math and line breaks, for text that isn't markdown (the student's answer, the task, the HVP), where
   * a `*` is a multiplication sign.
   */
  rich?: boolean;
}

function inlineMath(tex: string, key: number) {
  return (
    <span
      key={key}
      className="inline-block align-baseline mx-0.5"
      dangerouslySetInnerHTML={{ __html: renderKatexHtml(tex, false) }}
    />
  );
}

function displayMath(tex: string, key: number) {
  return (
    <div
      key={key}
      className="my-2.5 overflow-x-auto text-center py-1 bg-zinc-50/50 rounded"
      dangerouslySetInnerHTML={{ __html: renderKatexHtml(tex, true) }}
    />
  );
}

function renderInlines(inlines: RichInline[]): ReactNode {
  return inlines.map((inline, i) => {
    switch (inline.type) {
      case 'text':
        return <React.Fragment key={i}>{inline.text}</React.Fragment>;
      case 'bold':
        return (
          <strong key={i} className="font-semibold text-zinc-900">
            {renderInlines(inline.children)}
          </strong>
        );
      case 'italic':
        return <em key={i}>{renderInlines(inline.children)}</em>;
      case 'inline-math':
        return inlineMath(inline.tex, i);
      case 'break':
        return <br key={i} />;
    }
  });
}

function renderBlock(block: RichBlock, key: number): ReactNode {
  if (block.type === 'paragraph') return <p key={key}>{renderInlines(block.children)}</p>;
  if (block.type === 'display-math') return displayMath(block.tex, key);
  const items = block.items.map((item, i) => (
    <li key={i} className="pl-0.5 space-y-1">
      {item.blocks.length === 1 && item.blocks[0].type === 'paragraph'
        ? renderInlines(item.blocks[0].children)
        : item.blocks.map(renderBlock)}
    </li>
  ));
  return block.ordered ? (
    <ol key={key} start={block.start !== 1 ? block.start : undefined} className="list-decimal pl-5 space-y-1">
      {items}
    </ol>
  ) : (
    <ul key={key} className="list-disc pl-5 space-y-1">
      {items}
    </ul>
  );
}

/** Text with math, line breaks kept: the pre-T6 rendering, used for text that isn't markdown. */
function PlainContent({ content }: { content: string }) {
  const segments = useMemo(() => parseLatexSegments(content), [content]);
  return (
    <>
      {segments.map((segment, idx) => {
        if (segment.type === 'display-math') return displayMath(segment.content, idx);
        if (segment.type === 'inline-math') return inlineMath(segment.content, idx);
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
    </>
  );
}

/**
 * Model feedback or other text with KaTeX math. Rich text that is a single paragraph stays inline in the chosen
 * element; anything longer (paragraphs, lists, display math) is rendered as blocks in a div, since a <span> can't
 * hold them.
 */
export function LatexText({ content, className = '', as: Component = 'span', rich = true }: LatexTextProps) {
  const blocks = useMemo(() => (rich ? parseRichText(content || '') : []), [content, rich]);

  if (!content) return null;

  if (!rich) {
    return (
      <Component className={className}>
        <PlainContent content={content} />
      </Component>
    );
  }

  if (blocks.length === 1 && blocks[0].type === 'paragraph') {
    return <Component className={className}>{renderInlines(blocks[0].children)}</Component>;
  }

  return <div className={`space-y-2 ${className}`}>{blocks.map(renderBlock)}</div>;
}
