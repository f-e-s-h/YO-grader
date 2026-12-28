import { useSyncExternalStore } from 'react';
import type { InstallKind } from '@contract/types';
import { lastInstallKind, onInstallKindChange } from '../lib/installKind';

/** U10: how this copy was installed, by the server's last answer; null while unknown. */
export function useInstallKind(): InstallKind | null {
  return useSyncExternalStore(onInstallKindChange, () => lastInstallKind());
}
