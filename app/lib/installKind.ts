/**
 * U10: how this copy of YO Grader was installed, for the texts that say how to start it and where the extension is.
 * The server reports it (`GET /api/health` and `/api/update`), but not while it is down, so the last answer is kept
 * in the browser. Null while no server has said: the texts then cover both installs.
 */
import type { InstallKind } from '@contract/types';
import { asInstallKind } from '@domain/installKind';

export const INSTALL_KIND_STORAGE_KEY = 'yo-grader.installKind';

type KindStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const listeners = new Set<() => void>();

function browserStorage(): KindStorage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/** The install kind of the last server answer, or null when none was seen. */
export function lastInstallKind(storage: KindStorage | undefined = browserStorage()): InstallKind | null {
  try {
    return asInstallKind(storage?.getItem(INSTALL_KIND_STORAGE_KEY));
  } catch {
    return null;
  }
}

/** Keeps the install kind of a server's answer; a server that doesn't report one (before 0.4.0) makes it unknown. */
export function rememberInstallKind(value: unknown, storage: KindStorage | undefined = browserStorage()): void {
  const kind = asInstallKind(value);
  if (kind === lastInstallKind(storage)) return;
  try {
    if (kind) storage?.setItem(INSTALL_KIND_STORAGE_KEY, kind);
    else storage?.removeItem(INSTALL_KIND_STORAGE_KEY);
  } catch {
    // Unknown next time: both steps are shown.
  }
  listeners.forEach((listener) => listener());
}

/** Calls `listener` when the remembered kind changes. Returns the unsubscribe function. */
export function onInstallKindChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
