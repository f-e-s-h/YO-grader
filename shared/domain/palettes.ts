/**
 * The colours of every style, light and dark, for the app and the extension's panel. A style changes colours only:
 * the layout, the font and the shapes stay the same.
 *
 * Pure data plus the two choices behind it (style, light / dark / auto). `paletteVars` turns a palette into CSS
 * custom properties (`--color-ink`, …), the names the app's Tailwind tokens and the panel's stylesheet use.
 */

export type StyleName = 'graphite' | 'cobalt' | 'calculator';
export const STYLE_NAMES: readonly StyleName[] = ['graphite', 'cobalt', 'calculator'];
export const DEFAULT_STYLE: StyleName = 'graphite';

/** `auto` follows the system's light / dark setting. */
export type ThemeMode = 'light' | 'dark' | 'auto';
export const THEME_MODES: readonly ThemeMode[] = ['light', 'dark', 'auto'];
export const DEFAULT_THEME_MODE: ThemeMode = 'auto';

/** How dark mode's background looks. */
export type DarkBackground = 'soft' | 'black' | 'tinted';
export const DARK_BACKGROUNDS: readonly DarkBackground[] = ['soft', 'black', 'tinted'];
export const DEFAULT_DARK_BACKGROUND: DarkBackground = 'soft';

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
  /** Point blocks: earned, not earned, and the outline of the ones not earned. */
  block: string;
  'block-off': string;
  'block-edge': string;
  /** Under popups and toasts. */
  shade: string;
}

type Neutrals = Omit<Palette, 'accent' | 'accent-hover' | 'on-accent'>;
type Accent = Pick<Palette, 'accent' | 'accent-hover' | 'on-accent'>;

const LIGHT_GRAPHITE: Neutrals = {
  ground: '#ffffff',
  raised: '#ffffff',
  tint: '#f4f4f5',
  line: '#e6e6e8',
  faint: '#8b8d94',
  muted: '#5f626a',
  'ink-2': '#45474d',
  ink: '#26262b',
  strong: '#000000',
  block: '#26262b',
  'block-off': '#ffffff',
  'block-edge': '#8b8d94',
  shade: '#26262b2e',
};

const SOFT: Neutrals = {
  ground: '#1f2023',
  raised: '#27282c',
  tint: '#2f3035',
  line: '#3e3f46',
  faint: '#7f828b',
  muted: '#a6a8b0',
  'ink-2': '#cbccd2',
  ink: '#ececef',
  strong: '#ffffff',
  block: '#ececef',
  'block-off': '#1f2023',
  'block-edge': '#7f828b',
  shade: '#0000008c',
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
  block: '#f4f4f6',
  'block-off': '#000000',
  'block-edge': '#777a83',
  shade: '#000000cc',
};

/** The calculator's lit display, on a dark body: text and earned blocks take the display's pale green. */
const LCD_LIT = { ink: '#e2ead5', strong: '#f4f9ea', block: '#bccba3' };

const STYLES: Record<
  StyleName,
  { light: Neutrals & Accent; accentDark: Accent; dark: Record<DarkBackground, Neutrals> }
> = {
  graphite: {
    light: { ...LIGHT_GRAPHITE, accent: '#b8500f', 'accent-hover': '#9a430c', 'on-accent': '#ffffff' },
    accentDark: { accent: '#c25510', 'accent-hover': '#d1621a', 'on-accent': '#ffffff' },
    dark: {
      soft: SOFT,
      black: BLACK,
      tinted: {
        ground: '#211b17',
        raised: '#2a231e',
        tint: '#342b25',
        line: '#483c34',
        faint: '#8f8076',
        muted: '#b7aaa0',
        'ink-2': '#d8cdc5',
        ink: '#f3ece6',
        strong: '#ffffff',
        block: '#f3ece6',
        'block-off': '#211b17',
        'block-edge': '#8f8076',
        shade: '#0000008c',
      },
    },
  },
  cobalt: {
    light: { ...LIGHT_GRAPHITE, accent: '#25659d', 'accent-hover': '#1f5584', 'on-accent': '#ffffff' },
    accentDark: { accent: '#3476b4', 'accent-hover': '#4387c6', 'on-accent': '#ffffff' },
    dark: {
      soft: SOFT,
      black: BLACK,
      tinted: {
        ground: '#131c27',
        raised: '#1a2634',
        tint: '#223041',
        line: '#33445a',
        faint: '#73869d',
        muted: '#a0b2c6',
        'ink-2': '#c8d4e1',
        ink: '#eaf1f8',
        strong: '#ffffff',
        block: '#eaf1f8',
        'block-off': '#131c27',
        'block-edge': '#73869d',
        shade: '#0000008c',
      },
    },
  },
  calculator: {
    light: {
      ground: '#dbe1d0',
      raised: '#e7ecde',
      tint: '#ccd5bd',
      line: '#b9c5a8',
      faint: '#6f7c66',
      muted: '#4a5645',
      'ink-2': '#364030',
      ink: '#1b241a',
      strong: '#000000',
      block: '#1b241a',
      'block-off': '#c3cdb3',
      'block-edge': '#8c997f',
      shade: '#1b241a40',
      accent: '#e0a526',
      'accent-hover': '#d09516',
      'on-accent': '#1b241a',
    },
    accentDark: { accent: '#e0a526', 'accent-hover': '#ecb53d', 'on-accent': '#1b241a' },
    dark: {
      soft: { ...SOFT, ...LCD_LIT },
      black: { ...BLACK, ...LCD_LIT },
      tinted: {
        ground: '#19201a',
        raised: '#212a22',
        tint: '#2a352a',
        line: '#3b493a',
        faint: '#7c8c76',
        muted: '#a7b69f',
        'ink-2': '#c9d5bf',
        ...LCD_LIT,
        'block-off': '#19201a',
        'block-edge': '#7c8c76',
        shade: '#0000008c',
      },
    },
  },
};

/** The colours of a style. `background` matters in dark mode only. */
export function paletteFor(
  style: StyleName,
  dark: boolean,
  background: DarkBackground = DEFAULT_DARK_BACKGROUND
): Palette {
  const s = STYLES[style];
  return dark ? { ...s.dark[background], ...s.accentDark } : s.light;
}

/** A palette as CSS custom properties: `{ '--color-ink': '#26262b', … }`. */
export function paletteVars(palette: Palette): Record<`--color-${string}`, string> {
  return Object.fromEntries(Object.entries(palette).map(([name, value]) => [`--color-${name}`, value]));
}

export function isStyleName(value: unknown): value is StyleName {
  return STYLE_NAMES.includes(value as StyleName);
}

export function isThemeMode(value: unknown): value is ThemeMode {
  return THEME_MODES.includes(value as ThemeMode);
}
