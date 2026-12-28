/**
 * X4, U10: how YO Grader was installed, as remembered from the server's last answer, and what starts it. The portable
 * Windows zip starts from its .bat, a git checkout from the terminal. The app and the extension each remember the kind
 * in their own storage, because the server can't say it while it is down.
 */
import type { InstallKind } from '@contract/types';

/** What to run in the YO Grader folder. */
export const START_COMMAND: Readonly<Record<InstallKind, string>> = {
  portable: 'Start YO Grader.bat',
  source: 'npm run dev',
};

/** The install kind in a stored value or a server's answer; null when it is missing or not a known one. */
export function asInstallKind(value: unknown): InstallKind | null {
  return value === 'portable' || value === 'source' ? value : null;
}

/** The start step for this install, or both while the install is unknown. */
export function startCommand(kind: InstallKind | null, language: 'fi' | 'en'): string {
  if (kind) return START_COMMAND[kind];
  return `${START_COMMAND.portable} ${language === 'fi' ? 'tai' : 'or'} ${START_COMMAND.source}`;
}
