/**
 * The colours of the app and the extension's panel. The student picks a colour (orange, blue or their own hue) and a
 * background (light, tinted or black); the rest follows from those two. Only colours change: the layout, the font
 * and the shapes stay the same.
 *
 * `paletteVars` turns a palette into CSS custom properties (`--color-ink`, …), the names the app's Tailwind tokens
 * and the panel's stylesheet use. `sharedLook` is what the app tells the extension about the choice.
 */
import { contrast, oklchHex } from './oklch';

/** `own` is the hue the student set. */
export type AccentName = 'orange' | 'blue' | 'own';
export const ACCENT_NAMES: readonly AccentName[] = ['orange', 'blue', 'own'];

export interface Colour {
  accent: AccentName;
  /** The hue of `own`, 0 to 359 (OKLCH). Kept while another colour is picked. */
  hue: number;
}
export const DEFAULT_COLOUR: Colour = { accent: 'orange', hue: 185 };

/** `tinted` is dark in the picked colour (warm brown with orange, navy with blue). */
export type Background = 'light' | 'tinted' | 'black';
export type DarkBackground = Exclude<Background, 'light'>;
export const BACKGROUNDS: readonly Background[] = ['light', 'tinted', 'black'];
export const DEFAULT_DARK: DarkBackground = 'tinted';

export interface Palette {
  /** The page. */
  ground: string;
  /** Cards, inputs, popups and buttons on the page. */
  raised: string;
  /** The filled card (the first item of the queue, a grade's score) and hover fills. */
  tint: string;
  line: string;
  /** Outlines and icons that carry no text. */
  faint: string;
  muted: string;
  'ink-2': string;
  ink: string;
  /** `ink` when hovered. */
  strong: string;
  /** The one main action of a page. */
  accent: string;
  'accent-hover': string;
  'on-accent': string;
  /** The shadow under popups, panels and toasts. */
  shade: string;
}

type Neutrals = Omit<Palette, 'accent' | 'accent-hover' | 'on-accent'>;
type Accent = Pick<Palette, 'accent' | 'accent-hover' | 'on-accent'>;

const LIGHT: Neutrals = {
  ground: '#ffffff',
  raised: '#ffffff',
  tint: '#f4f4f5',
  line: '#e6e6e8',
  faint: '#8b8d94',
  muted: '#5f626a',
  'ink-2': '#45474d',
  ink: '#26262b',
  strong: '#000000',
  shade: '#26262b2e',
};

const BLACK: Neutrals = {
  ground: '#000000',
  raised: '#0d0d0f',
  tint: '#1a1a1d',
  line: '#2f2f34',
  faint: '#777a83',
  muted: '#a0a2aa',
  'ink-2': '#c8c9cf',
  ink: '#f4f4f6',
  strong: '#ffffff',
  shade: '#000000cc',
};

const TINTED_SHARED = { strong: '#ffffff', shade: '#0000008c' };

const TINTED_ORANGE: Neutrals = {
  ground: '#211b17',
  raised: '#2a231e',
  tint: '#342b25',
  line: '#483c34',
  faint: '#8f8076',
  muted: '#b7aaa0',
  'ink-2': '#d8cdc5',
  ink: '#f3ece6',
  ...TINTED_SHARED,
};

const TINTED_BLUE: Neutrals = {
  ground: '#131c27',
  raised: '#1a2634',
  tint: '#223041',
  line: '#33445a',
  faint: '#73869d',
  muted: '#a0b2c6',
  'ink-2': '#c8d4e1',
  ink: '#eaf1f8',
  ...TINTED_SHARED,
};

/**
 * The lightness ladder the two tints above share, and how colourful each step is in a warm (orange) and a cool (blue)
 * tint: warm hues look brown sooner, so they get less.
 */
const TINT_STEPS: Record<Exclude<keyof Neutrals, 'strong' | 'shade'>, [light: number, warm: number, cool: number]> = {
  ground: [0.225, 0.012, 0.025],
  raised: [0.263, 0.014, 0.031],
  tint: [0.301, 0.017, 0.036],
  line: [0.374, 0.021, 0.044],
  faint: [0.612, 0.024, 0.041],
  muted: [0.751, 0.021, 0.035],
  'ink-2': [0.86, 0.017, 0.022],
  ink: [0.951, 0.011, 0.012],
};

/** The tinted background in any hue. */
function tintedNeutrals(hue: number): Neutrals {
  const cool = (1 - Math.cos(((hue - 55) * Math.PI) / 180)) / 2;
  const steps = Object.entries(TINT_STEPS).map(([name, [light, warm, cold]]) => [
    name,
    oklchHex(light, warm + (cold - warm) * cool, hue),
  ]);
  return { ...(Object.fromEntries(steps) as Omit<Neutrals, 'strong' | 'shade'>), ...TINTED_SHARED };
}

/** Yellows only look yellow when they are light, so their buttons get dark text. */
const isYellow = (hue: number) => hue >= 72 && hue <= 128;

/** The lightest shade of `hue` at or below `start` that white text can be read on. */
function whiteTextAccent(start: number, hue: number, ratio: number): string {
  let light = start;
  while (light > 0.3 && contrast('#ffffff', oklchHex(light, 0.14, hue)) < ratio) light -= 0.005;
  return oklchHex(light, 0.14, hue);
}

/** The main button in any hue. On dark it is a little lighter, and lightens on hover instead of darkening. */
function ownAccent(hue: number, dark: boolean): Accent {
  if (isYellow(hue))
    return {
      accent: oklchHex(0.79, 0.15, hue),
      'accent-hover': oklchHex(dark ? 0.84 : 0.73, 0.15, hue),
      'on-accent': oklchHex(0.22, 0.03, hue),
    };
  return {
    accent: whiteTextAccent(dark ? 0.6 : 0.56, hue, 4.55),
    'accent-hover': whiteTextAccent(dark ? 0.65 : 0.49, hue, 3.6),
    'on-accent': '#ffffff',
  };
}

const ACCENTS: Record<Exclude<AccentName, 'own'>, { light: Accent; dark: Accent; tinted: Neutrals }> = {
  orange: {
    light: { accent: '#b8500f', 'accent-hover': '#9a430c', 'on-accent': '#ffffff' },
    dark: { accent: '#c25510', 'accent-hover': '#d1621a', 'on-accent': '#ffffff' },
    tinted: TINTED_ORANGE,
  },
  blue: {
    light: { accent: '#25659d', 'accent-hover': '#1f5584', 'on-accent': '#ffffff' },
    dark: { accent: '#3476b4', 'accent-hover': '#4387c6', 'on-accent': '#ffffff' },
    tinted: TINTED_BLUE,
  },
};

export function paletteFor(colour: Colour, background: Background): Palette {
  const { accent, hue } = colour;
  const dark = background !== 'light';
  const button = accent === 'own' ? ownAccent(hue, dark) : ACCENTS[accent][dark ? 'dark' : 'light'];
  if (background === 'light') return { ...LIGHT, ...button };
  if (background === 'black') return { ...BLACK, ...button };
  return { ...(accent === 'own' ? tintedNeutrals(hue) : ACCENTS[accent].tinted), ...button };
}

/** A palette as CSS custom properties: `{ '--color-ink': '#26262b', … }`. */
export function paletteVars(palette: Palette): Record<`--color-${string}`, string> {
  return Object.fromEntries(Object.entries(palette).map(([name, value]) => [`--color-${name}`, value]));
}

export const isAccentName = (value: unknown): value is AccentName => ACCENT_NAMES.includes(value as AccentName);
export const isBackground = (value: unknown): value is Background => BACKGROUNDS.includes(value as Background);
export const isDarkBackground = (value: unknown): value is DarkBackground => value === 'tinted' || value === 'black';

/** A whole hue from 0 to 359, or null when `value` isn't a number. */
export function toHue(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return ((Math.round(value) % 360) + 360) % 360;
}

/**
 * What the app's Appearance panel tells the extension: the colour, the dark background to use on dark exam pages, and
 * the motion setting. The app keeps it on `<html data-yo-look>`; the extension's script on the app's page reads it.
 */
export interface SharedLook extends Colour {
  dark: DarkBackground;
  motion: 'full' | 'subtle' | 'off';
}
export const SHARED_LOOK_ATTRIBUTE = 'data-yo-look';

/** Reads a `SharedLook` from the attribute's text. Null when it isn't one: any local page could have the attribute. */
export function parseSharedLook(text: string | null | undefined): SharedLook | null {
  try {
    const raw = JSON.parse(text ?? '') as Partial<SharedLook> | null;
    const hue = toHue(raw?.hue);
    const motion = raw?.motion;
    if (!raw || !isAccentName(raw.accent) || hue === null || !isDarkBackground(raw.dark)) return null;
    if (motion !== 'full' && motion !== 'subtle' && motion !== 'off') return null;
    return { accent: raw.accent, hue, dark: raw.dark, motion };
  } catch {
    return null;
  }
}
