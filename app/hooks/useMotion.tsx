import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { effectiveMotion, loadMotion, MotionLevel, saveMotion } from '../lib/motion';

interface MotionValue {
  /** The saved setting (Setup page). */
  saved: MotionLevel;
  /** What applies now: `off` when the system asks for reduced motion. */
  level: MotionLevel;
  /** True when the system's Reduce motion setting overrides the saved one. */
  systemReduce: boolean;
  setMotion: (level: MotionLevel) => void;
}

const MotionContext = createContext<MotionValue | null>(null);

function browserStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function reduceQuery(): MediaQueryList | undefined {
  return typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : undefined;
}

/** Holds the motion setting and puts the level on `<html data-motion>`, where index.css reads it. */
export function MotionProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState<MotionLevel>(() => loadMotion(browserStorage()));
  const [systemReduce, setSystemReduce] = useState(() => reduceQuery()?.matches ?? false);

  useEffect(() => {
    const query = reduceQuery();
    if (!query) return;
    const onChange = () => setSystemReduce(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const level = effectiveMotion(saved, systemReduce);
  useEffect(() => {
    document.documentElement.dataset.motion = level;
  }, [level]);

  const setMotion = useCallback((next: MotionLevel) => {
    setSaved(next);
    saveMotion(browserStorage(), next);
  }, []);

  const value = useMemo(() => ({ saved, level, systemReduce, setMotion }), [saved, level, systemReduce, setMotion]);
  return <MotionContext.Provider value={value}>{children}</MotionContext.Provider>;
}

export function useMotion(): MotionValue {
  const value = useContext(MotionContext);
  if (!value) throw new Error('useMotion must be used inside <MotionProvider>');
  return value;
}
