/**
 * The look: which style (`@domain/palettes`), and light, dark or as the system. Saved in this browser. `applyLook`
 * puts the colours on <html> as CSS variables, which every Tailwind token in index.css reads.
 */
import {
  DarkBackground,
  DARK_BACKGROUNDS,
  DEFAULT_DARK_BACKGROUND,
  DEFAULT_STYLE,
  DEFAULT_THEME_MODE,
  isStyleName,
  isThemeMode,
  paletteFor,
  paletteVars,
  StyleName,
  ThemeMode,
} from '@domain/palettes';

export interface Look {
  style: StyleName;
  mode: ThemeMode;
  background: DarkBackground;
}

export const DEFAULT_LOOK: Look = {
  style: DEFAULT_STYLE,
  mode: DEFAULT_THEME_MODE,
  background: DEFAULT_DARK_BACKGROUND,
};

export const LOOK_STORAGE_KEY = 'yo-grader.look';
/** The page colour shown last: index.html paints it before the app has loaded, so dark mode never flashes white. */
export const BOOT_STORAGE_KEY = 'yo-grader.ground';

export function loadLook(storage: Pick<Storage, 'getItem'> | undefined): Look {
  try {
    const saved = JSON.parse(storage?.getItem(LOOK_STORAGE_KEY) ?? 'null') as Partial<Look> | null;
    return {
      style: isStyleName(saved?.style) ? saved.style : DEFAULT_LOOK.style,
      mode: isThemeMode(saved?.mode) ? saved.mode : DEFAULT_LOOK.mode,
      background: DARK_BACKGROUNDS.includes(saved?.background as DarkBackground)
        ? (saved?.background as DarkBackground)
        : DEFAULT_LOOK.background,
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

/** Whether dark colours apply: the saved choice, or the system's when it is `auto`. */
export function isDark(mode: ThemeMode, systemDark: boolean): boolean {
  return mode === 'auto' ? systemDark : mode === 'dark';
}

/** Puts a look's colours on the page. `color-scheme` makes scrollbars and form controls follow. */
export function applyLook(
  root: HTMLElement,
  look: Look,
  dark: boolean,
  storage?: Pick<Storage, 'setItem'> | undefined
): void {
  const palette = paletteFor(look.style, dark, look.background);
  for (const [name, value] of Object.entries(paletteVars(palette))) root.style.setProperty(name, value);
  root.style.colorScheme = dark ? 'dark' : 'light';
  root.style.removeProperty('background');
  try {
    storage?.setItem(BOOT_STORAGE_KEY, palette.ground);
  } catch {
    // Blocked storage: the next load starts on white for a moment.
  }
}
