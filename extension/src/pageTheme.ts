/**
 * Whether the exam page around the panel is light or dark, so the panel matches it. Reads what the page shows (the
 * background behind the panel) instead of Valkolakki's class names, so it works for any theme and survives a rename.
 */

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
