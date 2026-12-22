import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import { Background, Colour, SHARED_LOOK_ATTRIBUTE, SharedLook } from '@domain/palettes';
import { applyLook, loadLook, Look, pickBackground, saveLook, setAuto, shownBackground } from '../lib/look';
import { useMotion } from './useMotion';

interface LookValue {
  look: Look;
  /** The background that shows now (`auto` follows the computer). */
  background: Background;
  setColour: (colour: Partial<Colour>) => void;
  setBackground: (background: Background) => void;
  setFollowSystem: (auto: boolean) => void;
}

const LookContext = createContext<LookValue | null>(null);

function browserStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function darkQuery(): MediaQueryList | undefined {
  return typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : undefined;
}

/**
 * Holds the look and puts its colours on <html> before the page paints. Also leaves the colour and the motion setting
 * on `<html data-yo-look>` for the browser extension, whose panel follows them. Goes inside `MotionProvider`.
 */
export function LookProvider({ children }: { children: ReactNode }) {
  const { saved: motion } = useMotion();
  const [look, setLook] = useState<Look>(() => loadLook(browserStorage()));
  const [systemDark, setSystemDark] = useState(() => darkQuery()?.matches ?? false);

  useEffect(() => {
    const query = darkQuery();
    if (!query) return;
    const onChange = () => setSystemDark(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const background = shownBackground(look, systemDark);
  useLayoutEffect(() => {
    applyLook(document.documentElement, look, background, browserStorage());
  }, [look, background]);

  useEffect(() => saveLook(browserStorage(), look), [look]);

  useEffect(() => {
    const shared: SharedLook = { accent: look.accent, hue: look.hue, dark: look.dark, motion };
    document.documentElement.setAttribute(SHARED_LOOK_ATTRIBUTE, JSON.stringify(shared));
  }, [look, motion]);

  const setColour = useCallback((colour: Partial<Colour>) => setLook((l) => ({ ...l, ...colour })), []);
  const setBackground = useCallback((next: Background) => setLook((l) => pickBackground(l, next)), []);
  const setFollowSystem = useCallback((auto: boolean) => setLook((l) => setAuto(l, auto, systemDark)), [systemDark]);

  const value = useMemo(
    () => ({ look, background, setColour, setBackground, setFollowSystem }),
    [look, background, setColour, setBackground, setFollowSystem]
  );
  return <LookContext.Provider value={value}>{children}</LookContext.Provider>;
}

export function useLook(): LookValue {
  const value = useContext(LookContext);
  if (!value) throw new Error('useLook must be used inside <LookProvider>');
  return value;
}
