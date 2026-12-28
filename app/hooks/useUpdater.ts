import { useCallback, useEffect, useRef, useState } from 'react';
import { UpdateStatus } from '@contract/types';
import { callUpdate, isBusy, UpdateResult, waitForVersion } from '../lib/update';
import { rememberInstallKind } from '../lib/installKind';

/** Update now / Go back: the server restarts, and the page waits for the new version. */
export type RestartPhase =
  | { kind: 'idle' }
  | { kind: 'working'; action: 'install' | 'rollback'; target: string }
  | { kind: 'timeout'; target: string };

const BUSY_POLL_MS = 2000;
const IDLE_POLL_MS = 10 * 60 * 1000;

/**
 * T11: the update status and actions, for the banner and the Setup page's Updates card. Asks the server again every
 * 2 s while it checks or downloads, and every 10 minutes otherwise when `poll` is set.
 */
export function useUpdater({ poll = false }: { poll?: boolean } = {}) {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [error, setError] = useState<{ message: string; httpStatus: number } | null>(null);
  const [busy, setBusy] = useState<null | 'loading' | 'checking' | 'settings'>('loading');
  const [phase, setPhase] = useState<RestartPhase>({ kind: 'idle' });
  const alive = useRef(true);

  const apply = useCallback((result: UpdateResult) => {
    if (!alive.current) return;
    if (result.ok === false) {
      setError({ message: result.error, httpStatus: result.httpStatus });
      return;
    }
    setStatus(result.status);
    rememberInstallKind(result.status.installKind);
    setError(null);
  }, []);

  const load = useCallback(async () => apply(await callUpdate('status')), [apply]);

  useEffect(() => {
    alive.current = true;
    load().finally(() => alive.current && setBusy(null));
    return () => {
      alive.current = false;
    };
  }, [load]);

  const serverBusy = isBusy(status);
  useEffect(() => {
    if (phase.kind !== 'idle' || (!serverBusy && !poll)) return;
    const timer = setInterval(load, serverBusy ? BUSY_POLL_MS : IDLE_POLL_MS);
    return () => clearInterval(timer);
  }, [load, poll, serverBusy, phase.kind]);

  const check = useCallback(async () => {
    setBusy('checking');
    apply(await callUpdate('check'));
    setBusy(null);
  }, [apply]);

  const setAutoInstallFixes = useCallback(
    async (autoInstallFixes: boolean) => {
      setBusy('settings');
      apply(await callUpdate('settings', { autoInstallFixes }));
      setBusy(null);
    },
    [apply]
  );

  const acknowledge = useCallback(async () => apply(await callUpdate('acknowledge')), [apply]);

  const restartInto = useCallback(async (action: 'install' | 'rollback', target: string) => {
    setError(null);
    setPhase({ kind: 'working', action, target });
    const result = await callUpdate(action);
    if (result.ok === false) {
      setPhase({ kind: 'idle' });
      setError({ message: result.error, httpStatus: result.httpStatus });
      return;
    }
    if (await waitForVersion(target)) window.location.reload();
    else setPhase({ kind: 'timeout', target });
  }, []);

  const install = useCallback(() => {
    if (status?.latest) return restartInto('install', status.latest.version);
  }, [restartInto, status]);

  const rollback = useCallback(() => {
    if (status?.previous) return restartInto('rollback', status.previous);
  }, [restartInto, status]);

  return { status, error, busy, phase, check, setAutoInstallFixes, acknowledge, install, rollback };
}
