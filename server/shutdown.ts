/**
 * L17: what the server does before it stops: a pending sync change is written first, so the other computer gets the last
 * grade. Ctrl+C is SIGINT, the portable launcher forwards SIGTERM, and closing the window is SIGHUP.
 */
export const SHUTDOWN_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

/** Windows ends the process some seconds after its window is closed, so waiting longer has no use. */
const FLUSH_TIMEOUT_MS = 4000;

interface ProcessLike {
  on(signal: string, listener: () => void): unknown;
  exit(code: number): void;
}

/** Runs `flush` on the first signal and then exits. A second signal, or a flush that hangs, exits at once. */
export function flushOnShutdown(
  flush: () => Promise<unknown>,
  { target = process as ProcessLike, timeoutMs = FLUSH_TIMEOUT_MS } = {}
): void {
  let stopping = false;
  const stop = () => {
    if (stopping) return target.exit(0);
    stopping = true;
    const timer = setTimeout(() => target.exit(0), timeoutMs);
    flush()
      .catch(() => {})
      .finally(() => {
        clearTimeout(timer);
        target.exit(0);
      });
  };
  for (const signal of SHUTDOWN_SIGNALS) target.on(signal, stop);
}
