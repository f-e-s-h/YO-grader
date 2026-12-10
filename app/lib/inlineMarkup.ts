export interface InlinePart {
  type: 'text' | 'code' | 'strong' | 'em';
  text: string;
}

const INLINE = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/;

/** Splits a UI string with `code`, **bold** and *italics* into parts. For our own i18n strings, not model output. */
export function parseInlineMarkup(text: string): InlinePart[] {
  return text
    .split(INLINE)
    .filter((part) => part !== '')
    .map((part): InlinePart => {
      if (part.length > 2 && part.startsWith('`') && part.endsWith('`'))
        return { type: 'code', text: part.slice(1, -1) };
      if (part.length > 4 && part.startsWith('**') && part.endsWith('**'))
        return { type: 'strong', text: part.slice(2, -2) };
      if (part.length > 2 && part.startsWith('*') && part.endsWith('*')) return { type: 'em', text: part.slice(1, -1) };
      return { type: 'text', text: part };
    });
}
