/**
 * X4: how to start YO Grader on this computer, for the "server not responding" texts. The portable Windows zip starts
 * from its .bat, a git checkout from the terminal. `GET /api/health` says which one it is (`installKind`), but not
 * while the server is down, so the last answer is remembered in `chrome.storage.local`.
 */
import type { HealthResponse, InstallKind } from '@contract/types';
import { asInstallKind } from '@domain/installKind';

export { asInstallKind, startCommand } from '@domain/installKind';

/** The key in `chrome.storage.local`. */
export const INSTALL_KIND_KEY = 'installKind';

/**
 * Keeps the install kind of a health answer. A server that doesn't report one (before 0.4.0) makes it unknown again;
 * an answer that isn't YO Grader's changes nothing. Never throws: this is only a hint.
 */
export async function rememberInstallKind(health: Partial<HealthResponse> | null | undefined): Promise<void> {
  if (health?.status !== 'ok') return;
  try {
    await chrome.storage.local.set({ [INSTALL_KIND_KEY]: asInstallKind(health.installKind) });
  } catch {
    // Unknown next time: both steps are shown.
  }
}

/** The install kind of the last health answer, or null when none was seen. */
export async function lastInstallKind(): Promise<InstallKind | null> {
  try {
    return asInstallKind((await chrome.storage.local.get(INSTALL_KIND_KEY))[INSTALL_KIND_KEY]);
  } catch {
    return null;
  }
}
