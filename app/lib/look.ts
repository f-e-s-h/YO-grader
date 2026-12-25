/**
 * The look: the colour and background picked in the Appearance panel, saved in this browser. `applyLook` puts the
 * colours (`@domain/palettes`) on <html> as CSS variables, which every Tailwind token in index.css reads.
 */
import {
  Background,
  Colour,
  DarkBackground,
  DEFAULT_COLOUR,
  DEFAULT_DARK,
  isAccentName,
  isBackground,
  isDarkBackground,
  paletteFor,
  paletteVars,
  toHue,
} from '@domain/palettes';

export interface Look extends Colour {
  /** The background picked by hand. Used while `auto` is off. */
  background: Background;
  /** Follow the computer: light while it is light, `dark` while it is dark. */
  auto: boolean;
  /** The dark background picked last: for `auto`, and for the grading panel on dark exam pages. */
  dark: DarkBackground;
}

export const DEFAULT_LOOK: Look = { ...DEFAULT_COLOUR, background: 'light', auto: true, dark: DEFAULT_DARK };

export const LOOK_STORAGE_KEY = 'yo-grader.look';
/** The page colour shown last: index.html paints it before the app has loaded, so dark mode never flashes white. */
export const BOOT_STORAGE_KEY = 'yo-grader.ground';

export function loadLook(storage: Pick<Storage, 'getItem'> | undefined): Look {
  try {
    const saved = JSON.parse(storage?.getItem(LOOK_STORAGE_KEY) ?? 'null') as Partial<Look> | null;
    return {
      accent: isAccentName(saved?.accent) ? saved.accent : DEFAULT_LOOK.accent,
      hue: toHue(saved?.hue) ?? DEFAULT_LOOK.hue,
      background: isBackground(saved?.background) ? saved.background : DEFAULT_LOOK.background,
      auto: typeof saved?.auto === 'boolean' ? saved.auto : DEFAULT_LOOK.auto,
      dark: isDarkBackground(saved?.dark) ? saved.dark : DEFAULT_LOOK.dark,
    };
  } catch {
    return DEFAULT_LOOK;
  }
}

export function saveLook(storage: Pick<Storage, 'setItem'> | undefined, look: Look): void {
  try {
    storage?.setItem(LOOK_STORAGE_KEY, JSON.stringify(look));
  } catch {
    // Blocked storage: the choice lasts until the tab closes.
  }
}

/** The background that shows now. */
export function shownBackground(look: Look, systemDark: boolean): Background {
  if (!look.auto) return look.background;
  return systemDark ? look.dark : 'light';
}

/** Picking a background shows it at once, so it stops following the computer. A dark one is remembered. */
export function pickBackground(look: Look, background: Background): Look {
  return { ...look, background, auto: false, dark: background === 'light' ? look.dark : background };
}

/** Turning "follow the computer" off keeps what shows now. */
export function setAuto(look: Look, auto: boolean, systemDark: boolean): Look {
  return auto ? { ...look, auto } : { ...look, auto, background: shownBackground(look, systemDark) };
}

/** Puts the colours on the page. `color-scheme` makes scrollbars and form controls follow. */
export function applyLook(
  root: HTMLElement,
  look: Look,
  background: Background,
  storage?: Pick<Storage, 'setItem'> | undefined
): void {
  const palette = paletteFor(look, background);
  for (const [name, value] of Object.entries(paletteVars(palette))) root.style.setProperty(name, value);
  root.style.colorScheme = background === 'light' ? 'light' : 'dark';
  root.style.removeProperty('background');
  try {
    storage?.setItem(BOOT_STORAGE_KEY, palette.ground);
  } catch {
    // Blocked storage: the next load starts on white for a moment.
  }
}
