import { Fragment } from 'react';
import { parseInlineMarkup } from '../lib/inlineMarkup';

/** Renders a UI string with `code`, **bold** and *italics* (see app/i18n/fi.ts). */
export function InlineText({
  text,
  strongClassName = 'font-semibold text-zinc-800',
}: {
  text: string;
  strongClassName?: string;
}) {
  return (
    <>
      {parseInlineMarkup(text).map((part, i) => {
        if (part.type === 'code')
          return (
            <code key={i} className="text-xs bg-zinc-100 px-1 py-0.5 rounded">
              {part.text}
            </code>
          );
        if (part.type === 'strong')
          return (
            <strong key={i} className={strongClassName}>
              {part.text}
            </strong>
          );
        if (part.type === 'em') return <em key={i}>{part.text}</em>;
        return <Fragment key={i}>{part.text}</Fragment>;
      })}
    </>
  );
}
