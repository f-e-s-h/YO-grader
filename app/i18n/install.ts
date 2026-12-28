import type { InstallKind } from '@contract/types';
import { START_COMMAND } from '@domain/installKind';

/** U10: which install a text is for; null while it is unknown, and the text then covers both. */
export type Install = InstallKind | null;

/** The start step as inline code, e.g. "`npm run dev`", or both joined with `or` ("tai" / "or"). */
export function startStep(install: Install, or: string): string {
  if (install) return `\`${START_COMMAND[install]}\``;
  return `\`${START_COMMAND.portable}\` ${or} \`${START_COMMAND.source}\``;
}

/** The text for this install. */
export function byInstall<T>(install: Install, texts: Record<InstallKind | 'unknown', T>): T {
  return texts[install ?? 'unknown'];
}
