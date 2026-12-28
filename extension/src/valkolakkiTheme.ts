/**
 * The grading panel in the colours of Valkolakki's own theme (its "Teematin" menu: two greens, blue, yellow, two dark
 * greys and the black 3am). Every theme sets the same `--color-…` variables on the page's root; this turns them into
 * the panel's palette. Pure, so all seven themes are tested. `pageTheme.ts` reads the variables from the page.
 */
import { contrast, luminance } from '@domain/oklch';
import type { Palette } from '@domain/palettes';

/** The variables used, without `--color-`. */
export const THEME_COLOURS = [
  'surface',
  'text',
  'text-muted',
  'text-on-primary',
  'grey-050',
  'grey-175',
  'grey-400',
  'grey-700',
  'primary',
  'primary-dark',
  'link',
  'link-hover',
] as const;

/** Their values as `#rrggbb`. A variable the page doesn't have is missing. */
export type ThemeColours = Partial<Record<(typeof THEME_COLOURS)[number], string>>;

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** `a` with `part` (0 to 1) of `b` mixed in. */
function mix(a: string, b: string, part: number): string {
  const [from, to] = [channels(a), channels(b)];
  return `#${from
    .map((v, i) =>
      Math.round(v + (to[i] - v) * part)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;
}

/** `colour`, moved towards `target` only as far as it takes to reach `ratio` on every one of `surfaces`. */
function readable(colour: string, surfaces: string[], ratio: number, target: string): string {
  for (let part = 0; part < 1; part += 0.05) {
    const candidate = mix(colour, target, part);
    if (surfaces.every((surface) => contrast(candidate, surface) >= ratio)) return candidate;
  }
  return target;
}

/**
 * The panel's palette in the page's theme, or null when the page has no usable theme (Valkolakki renamed its
 * variables, say): the panel then uses the colours picked in YO Grader.
 */
export function themePalette(theme: ThemeColours): Palette | null {
  const { surface, text } = theme;
  // Dark themes' `primary` is nearly their background (it colours window bars). Their one bright colour is the links'.
  const accent = theme.link ?? theme.primary;
  if (!surface || !text || !accent || contrast(text, surface) < 4.5) return null;

  const dark = luminance(surface) < luminance(text);
  const strong = dark ? '#ffffff' : '#000000';
  // 3am has the same black for both, which would hide the score's box and what is hovered.
  const grey = theme['grey-050'];
  const tint = grey && grey !== surface ? grey : mix(surface, text, 0.1);
  const surfaces = [surface, tint];
  return {
    ground: surface,
    raised: surface,
    tint,
    line: theme['grey-175'] ?? mix(surface, text, 0.18),
    faint: readable(theme['grey-400'] ?? mix(surface, text, 0.5), [surface], 3, text),
    muted: readable(theme['text-muted'] ?? mix(surface, text, 0.7), surfaces, 4.5, text),
    'ink-2': readable(theme['grey-700'] ?? text, surfaces, 4.5, strong),
    ink: readable(text, surfaces, 4.5, strong),
    strong,
    accent,
    'accent-hover': theme['link-hover'] ?? theme['primary-dark'] ?? mix(accent, strong, 0.15),
    'on-accent':
      [theme['text-on-primary'], surface, '#ffffff'].find((c) => c && contrast(c, accent) >= 4.5) ?? '#000000',
    shade: dark ? '#0000008c' : '#26262b2e',
  };
}
