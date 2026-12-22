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
import { applyLook, isDark, loadLook, Look, saveLook } from '../lib/look';

interface LookValue {
  look: Look;
  /** Whether the dark colours show now. */
  dark: boolean;
  setLook: (change: Partial<Look>) => void;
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

/** Holds the style and light / dark choice and puts its colours on <html> before the page paints. */
export function LookProvider({ children }: { children: ReactNode }) {
  const [look, setLookState] = useState<Look>(() => loadLook(browserStorage()));
  const [systemDark, setSystemDark] = useState(() => darkQuery()?.matches ?? false);

  useEffect(() => {
    const query = darkQuery();
    if (!query) return;
    const onChange = () => setSystemDark(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const dark = isDark(look.mode, systemDark);
  useLayoutEffect(() => {
    applyLook(document.documentElement, look, dark, browserStorage());
  }, [look, dark]);

  const setLook = useCallback((change: Partial<Look>) => {
    setLookState((current) => {
      const next = { ...current, ...change };
      saveLook(browserStorage(), next);
      return next;
    });
  }, []);

  const value = useMemo(() => ({ look, dark, setLook }), [look, dark, setLook]);
  return <LookContext.Provider value={value}>{children}</LookContext.Provider>;
}

export function useLook(): LookValue {
  const value = useContext(LookContext);
  if (!value) throw new Error('useLook must be used inside <LookProvider>');
  return value;
}
