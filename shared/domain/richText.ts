/**
 * Rich text for model feedback (S5): the markdown the models write (bold, italics, ordered and
 * unordered lists, paragraphs, line breaks) together with $…$ / $$…$$ math, as a small typed tree.
 * The React app and the extension's panel each render this tree in their own way.
 *
 * Math is found first with parseLatexSegments (so `\[…\]`, `\(…\)`, bare `\frac{…}{…}` and the
 * other cases it handles work the same) and is never read as markdown: `$a*b*c$` stays math.
 */
import { parseLatexSegments } from './latexSegments';

export type RichInline =
  | { type: 'text'; text: string }
  | { type: 'bold'; children: RichInline[] }
  | { type: 'italic'; children: RichInline[] }
  | { type: 'inline-math'; tex: string }
  /** A single newline inside a paragraph. */
  | { type: 'break' };

export type RichBlock =
  | { type: 'paragraph'; children: RichInline[] }
  /** `start` is the first item's number of an ordered list (1 unless the text says otherwise). */
  | { type: 'list'; ordered: boolean; start: number; items: RichListItem[] }
  | { type: 'display-math'; tex: string };

/** A list item holds blocks: its text, display math under it, or a nested list. */
export interface RichListItem {
  blocks: RichBlock[];
}

// Math is replaced by placeholders before the markdown pass: OPEN + index + CLOSE.
const OPEN = '\uE000';
const CLOSE = '\uE001';
const PLACEHOLDER = /\uE000(\d+)\uE001/;
const DISPLAY_LINE = /^\uE000(\d+)\uE001$/;

interface MathPiece {
  display: boolean;
  tex: string;
}

/**
 * Parses model feedback into blocks.
 *
 * - Paragraphs are separated by blank lines; a single newline inside one becomes a `break`.
 * - `- `, `* ` and `+ ` start unordered items, `1. ` and `1) ` ordered ones. Lines indented under
 *   an item (or following it without a blank line) belong to that item; an indented list inside
 *   an item is a nested list.
 * - `**bold**` / `__bold__`, `*italic*` / `_italic_` (an underscore only outside words, so
 *   `x_1` or `snake_case` stay text). `\*` is a literal asterisk.
 * - `# Heading` lines become a paragraph with bold text.
 * - `$$…$$` (and `\[…\]`) is always its own block; `$…$` (and `\(…\)`) is inline math.
 */
export function parseRichText(text: string): RichBlock[] {
  if (!text) return [];
  const math: MathPiece[] = [];
  const parts = parseLatexSegments(text.replace(/[\uE000\uE001]/g, '')).map((segment) => {
    if (segment.type === 'text') return segment.content;
    math.push({ display: segment.type === 'display-math', tex: segment.content });
    return `${OPEN}${math.length - 1}${CLOSE}`;
  });
  // Display math gets a line of its own, without adding a blank line (it stays in a list item).
  const marked = parts
    .map((part, index) => {
      if (!DISPLAY_LINE.test(part) || !math[Number(part.slice(1, -1))]?.display) return part;
      const before = index > 0 && !parts[index - 1].endsWith('\n') ? '\n' : '';
      const after = index < parts.length - 1 && !parts[index + 1].startsWith('\n') ? '\n' : '';
      return before + part + after;
    })
    .join('');
  const lines = marked.replace(/\r\n?/g, '\n').split('\n');
  return parseBlocks(lines, math);
}

const UNORDERED_ITEM = /^( *)([-*+])[ \t]+(.*)$/;
const ORDERED_ITEM = /^( *)(\d{1,9})([.)])[ \t]+(.*)$/;
const HEADING = /^ {0,3}#{1,6}[ \t]+(.*?)[ \t#]*$/;

interface ItemStart {
  indent: number;
  ordered: boolean;
  number: number;
  contentIndent: number;
  content: string;
}

function matchItem(line: string): ItemStart | null {
  const expanded = line.replace(/\t/g, '    ');
  const ordered = ORDERED_ITEM.exec(expanded);
  if (ordered) {
    const [, spaces, digits, delimiter, content] = ordered;
    return {
      indent: spaces.length,
      ordered: true,
      number: Number(digits),
      contentIndent: spaces.length + digits.length + delimiter.length + 1,
      content,
    };
  }
  const unordered = UNORDERED_ITEM.exec(expanded);
  if (unordered) {
    const [, spaces, , content] = unordered;
    // "**bold** text" is not an item (no space after the first "*"); an item needs text.
    if (!content.trim()) return null;
    return { indent: spaces.length, ordered: false, number: 1, contentIndent: spaces.length + 2, content };
  }
  return null;
}

function indentOf(line: string): number {
  return /^ */.exec(line.replace(/\t/g, '    '))![0].length;
}

function isBlank(line: string): boolean {
  return line.trim() === '';
}

function parseBlocks(lines: string[], math: MathPiece[]): RichBlock[] {
  const blocks: RichBlock[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length > 0) {
      const children = parseInline(paragraph.join('\n'), math);
      if (children.length > 0) blocks.push({ type: 'paragraph', children });
      paragraph = [];
    }
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) {
      flush();
      i++;
      continue;
    }

    const display = DISPLAY_LINE.exec(line.trim());
    if (display) {
      flush();
      const piece = math[Number(display[1])];
      if (piece) blocks.push(piece.display ? { type: 'display-math', tex: piece.tex } : inlineAsBlock(piece));
      i++;
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      const children = parseInline(heading[1], math);
      if (children.length > 0) blocks.push({ type: 'paragraph', children: [{ type: 'bold', children }] });
      i++;
      continue;
    }

    const item = matchItem(line);
    if (item) {
      flush();
      const list = parseList(lines, i, item, math);
      blocks.push(list.block);
      i = list.next;
      continue;
    }

    paragraph.push(line.trim());
    i++;
  }
  flush();
  return blocks;
}

function inlineAsBlock(piece: MathPiece): RichBlock {
  return { type: 'paragraph', children: [{ type: 'inline-math', tex: piece.tex }] };
}

/** Parses one list starting at lines[start]; returns the block and the index after it. */
function parseList(
  lines: string[],
  start: number,
  first: ItemStart,
  math: MathPiece[]
): { block: RichBlock; next: number } {
  const items: RichListItem[] = [];
  let i = start;
  let current: ItemStart | null = first;

  while (current) {
    const itemLines = [current.content];
    const contentIndent = current.contentIndent;
    const markerIndent = current.indent;
    i++;
    let sawBlank = false;
    let nextItem: ItemStart | null = null;

    while (i < lines.length) {
      const line = lines[i];
      if (isBlank(line)) {
        sawBlank = true;
        itemLines.push('');
        i++;
        continue;
      }
      const indent = indentOf(line);
      const sibling = matchItem(line);
      if (indent >= markerIndent + 2) {
        // Indented under the item: continuation or a nested list.
        itemLines.push(line.replace(/\t/g, '    ').slice(Math.min(indent, contentIndent)));
        sawBlank = false;
        i++;
        continue;
      }
      if (sibling) {
        if (sibling.ordered === first.ordered && sibling.indent >= first.indent) nextItem = sibling;
        break;
      }
      if (sawBlank) break; // A blank line, then unindented text: the list has ended.
      // Lazy continuation: unindented text right after the item's text.
      itemLines.push(line.trim());
      i++;
    }

    while (itemLines.length > 0 && isBlank(itemLines[itemLines.length - 1])) itemLines.pop();
    items.push({ blocks: parseBlocks(itemLines, math) });
    current = nextItem;
  }

  // Give back trailing blank lines so the caller sees where the list ended.
  while (i > start + 1 && isBlank(lines[i - 1])) i--;
  return { block: { type: 'list', ordered: first.ordered, start: first.number, items }, next: i };
}

/** Parses inline markdown (bold, italics, math placeholders, line breaks) in one paragraph. */
function parseInline(text: string, math: MathPiece[]): RichInline[] {
  const out: RichInline[] = [];
  let buffer = '';
  const pushText = (value: string) => {
    if (!value) return;
    const last = out[out.length - 1];
    if (last && last.type === 'text') last.text += value;
    else out.push({ type: 'text', text: value });
  };
  const flush = () => {
    pushText(buffer);
    buffer = '';
  };

  let i = 0;
  while (i < text.length) {
    const ch = text[i];

    if (ch === '\\' && /[*_\\]/.test(text[i + 1] || '')) {
      buffer += text[i + 1];
      i += 2;
      continue;
    }

    if (ch === OPEN) {
      const match = PLACEHOLDER.exec(text.slice(i));
      if (match && match.index === 0) {
        flush();
        const piece = math[Number(match[1])];
        if (piece) out.push({ type: 'inline-math', tex: piece.tex });
        i += match[0].length;
        continue;
      }
    }

    if (ch === '\n') {
      flush();
      out.push({ type: 'break' });
      i++;
      continue;
    }

    if (ch === '*' || ch === '_') {
      const double = text[i + 1] === ch;
      const delimiter = double ? ch + ch : ch;
      const close = findClosing(text, i, delimiter);
      if (close > 0) {
        flush();
        const inner = parseInline(text.slice(i + delimiter.length, close), math);
        if (inner.length > 0) out.push({ type: double ? 'bold' : 'italic', children: inner });
        i = close + delimiter.length;
        continue;
      }
      // An unmatched run of delimiters is text.
      buffer += delimiter;
      i += delimiter.length;
      continue;
    }

    buffer += ch;
    i++;
  }
  flush();

  // Drop line breaks at the edges.
  while (out.length > 0 && out[0].type === 'break') out.shift();
  while (out.length > 0 && out[out.length - 1].type === 'break') out.pop();
  return out;
}

const WORD_CHAR = /[\p{L}\p{N}]/u;

/**
 * The index of the delimiter that closes the one at `open`, or -1. The opening delimiter must be
 * followed by a non-space and the closing one preceded by a non-space; `_` must also not touch a
 * letter or digit on its outer side. A single `*` does not close on a `**`.
 */
function findClosing(text: string, open: number, delimiter: string): number {
  const ch = delimiter[0];
  const afterOpen = text[open + delimiter.length];
  if (!afterOpen || /\s/.test(afterOpen)) return -1;
  if (ch === '_' && open > 0 && WORD_CHAR.test(text[open - 1])) return -1;

  for (let j = open + delimiter.length + 1; j <= text.length - delimiter.length; j++) {
    if (text[j] === '\\') {
      j++;
      continue;
    }
    if (text.slice(j, j + delimiter.length) !== delimiter) continue;
    if (/\s/.test(text[j - 1])) continue;
    if (delimiter.length === 1 && (text[j + 1] === ch || text[j - 1] === ch)) {
      // Skip over a "**" inside an italic span.
      if (text[j + 1] === ch) j++;
      continue;
    }
    if (ch === '_' && WORD_CHAR.test(text[j + delimiter.length] || '')) continue;
    return j;
  }
  return -1;
}
