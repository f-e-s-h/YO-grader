/**
 * The look shared by every page, as Tailwind class lists (tokens in index.css). The accent only on `CTA`,
 * the one thing to do next on a page. Colours are always tokens: a fixed white or black breaks dark mode.
 */

/** The page's h1 and the line under it. */
export const PAGE_TITLE = 'm-0 text-5xl leading-[1.05] font-bold text-ink';
export const PAGE_LEAD = 'm-0 text-[19px] text-ink-2';

/** A section heading inside a page. */
export const SECTION_TITLE = 'm-0 text-xl font-semibold text-ink';

/** The one main action of a page. */
export const CTA =
  'inline-flex items-center gap-2 rounded-[10px] bg-accent px-5 py-3 font-semibold text-on-accent no-underline hover:bg-accent-hover hover:text-on-accent cursor-pointer disabled:opacity-60 disabled:cursor-default';

/** Any other button. */
export const BUTTON =
  'inline-flex items-center gap-2 rounded-[10px] border border-line bg-raised px-4 py-2.5 font-semibold text-ink no-underline hover:bg-tint cursor-pointer disabled:opacity-60 disabled:cursor-default';

/** The main button inside a form or card, at `BUTTON`'s size: filled with ink. */
export const BUTTON_DARK =
  'inline-flex items-center gap-2 rounded-[10px] border border-ink bg-ink px-4 py-2.5 font-semibold text-ground no-underline hover:bg-strong hover:border-strong cursor-pointer disabled:opacity-60 disabled:cursor-default';

/** A small button, e.g. in a toolbar. */
export const BUTTON_SM =
  'inline-flex items-center gap-1.5 rounded-lg border border-line bg-raised px-3 py-1.5 text-[15px] font-semibold text-ink no-underline hover:bg-tint cursor-pointer disabled:opacity-60 disabled:cursor-default';

/** The main action inside a card, when the page's one CTA is elsewhere: filled with ink, never the accent. */
export const BUTTON_SM_DARK =
  'inline-flex items-center gap-1.5 rounded-lg border border-ink bg-ink px-3 py-1.5 text-[15px] font-semibold text-ground no-underline hover:bg-strong hover:border-strong cursor-pointer disabled:opacity-60 disabled:cursor-default';

/** A card on a settings-like page (Setup): bordered, roomy. */
export const PANEL = 'rounded-[14px] border border-line bg-raised p-6 flex flex-col gap-4';

/** Small print under a control. */
export const HELP = 'm-0 text-[15px] text-muted';

/** A label and value list: `<dl className={FACTS}>` with `<dt>` / `<dd>` pairs. */
export const FACTS = 'm-0 grid grid-cols-[auto_1fr] gap-x-5 gap-y-1.5 [&_dt]:text-muted [&_dd]:m-0 [&_dd]:text-ink';

const LINK_BASE =
  'text-ink underline underline-offset-[3px] decoration-1 hover:text-strong cursor-pointer bg-transparent border-0 p-0';

/** A text link that does something (underlined, graphite). */
export const LINK = `font-semibold ${LINK_BASE}`;

/** A link inside a list of things (Recently graded), at the text's own weight. */
export const LINK_PLAIN = `font-normal ${LINK_BASE}`;

/** A bordered box. `CARD_TINT` is the filled one used for the first, most important item. */
export const CARD = 'rounded-[14px] border border-line bg-raised';
export const CARD_TINT = 'rounded-[14px] bg-tint';

/** A round count badge (queue position). Add `BADGE_FILLED` or `BADGE_OUTLINE` for its colours. */
export const BADGE =
  'flex h-8 w-8 items-center justify-center rounded-full border-[1.5px] border-ink font-bold tabular';
export const BADGE_FILLED = 'bg-ink text-ground';
export const BADGE_OUTLINE = 'bg-raised text-ink';

/** A small outlined label, e.g. "low confidence". Never coloured: an icon carries the meaning with it. */
export const TAG = 'inline-flex items-center gap-1 rounded-md border border-line px-2 py-0.5 text-[14px] text-ink-2';

/** Form inputs. */
export const INPUT =
  'rounded-[10px] border border-line bg-raised px-3 py-2.5 text-ink placeholder:text-faint focus:outline-2 focus:outline-ink focus:outline-offset-2';

/** A round choice in a row of choices (a filter); pair it with `aria-pressed`. */
export const chipClass = (active: boolean) =>
  `inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[15px] cursor-pointer ${
    active ? 'border-ink bg-ink text-ground font-semibold' : 'border-line bg-raised text-ink hover:bg-tint'
  }`;
