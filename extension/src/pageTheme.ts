/**
 * What the exam page around the panel looks like, so the panel matches it: Valkolakki's theme colours and, for a page
 * without them, whether it is light or dark. That is read from the background behind the panel, not from class names.
 */
import { THEME_COLOURS, type ThemeColours } from './valkolakkiTheme';

/** Any CSS colour as red, green, blue (0-255) and alpha (0-1). A canvas reads every format, `oklch(…)` too. */
function parseColour(css: string): [number, number, number, number] | null {
  const ctx = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.fillStyle = css;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  return [r, g, b, a / 255];
}

/** Perceived brightness, 0 to 1. */
const brightness = ([r, g, b]: readonly number[]) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;

/**
 * True when the nearest solid background behind `element` is dark. With none (a transparent frame, or an image), light
 * text around it means a dark page.
 */
export function isOnDarkPage(element: Element | null): boolean {
  for (let el = element; el; el = el.parentElement) {
    const colour = parseColour(getComputedStyle(el).backgroundColor);
    if (colour && colour[3] >= 0.5) return brightness(colour) < 0.45;
  }
  const text = element && parseColour(getComputedStyle(element).color);
  return Boolean(text && text[3] >= 0.5 && brightness(text) > 0.65);
}

const hexCache = new Map<string, string | null>();

/** A solid CSS colour as `#rrggbb`; null for anything else (a see-through colour, a name that isn't a colour). */
function toHex(css: string): string | null {
  let hex = hexCache.get(css);
  if (hex === undefined) {
    const colour = CSS.supports('color', css) ? parseColour(css) : null;
    hex =
      colour && colour[3] === 1
        ? `#${colour
            .slice(0, 3)
            .map((v) => v.toString(16).padStart(2, '0'))
            .join('')}`
        : null;
    hexCache.set(css, hex);
  }
  return hex;
}

/** The colours of the theme the page has now (`--color-…` on its root). Empty on a page without them. */
export function readThemeColours(): ThemeColours {
  const style = getComputedStyle(document.documentElement);
  const theme: ThemeColours = {};
  for (const name of THEME_COLOURS) {
    const value = style.getPropertyValue(`--color-${name}`).trim();
    const hex = value ? toHex(value) : null;
    if (hex) theme[name] = hex;
  }
  return theme;
}
