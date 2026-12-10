import { useCallback, useEffect, useRef, useState } from 'react';

/** How long a deleted grade can still be restored with Undo before the DELETE is sent. */
export const UNDO_DELAY_MS = 6000;

export interface PendingDelete {
  id: string;
  title: string;
}

export interface FailedDelete {
  key: number;
  title: string;
}

async function sendDelete(id: string, keepalive = false): Promise<void> {
  const res = await fetch(`/api/revisions/${encodeURIComponent(id)}`, { method: 'DELETE', keepalive });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) throw new Error(`DELETE /api/revisions/${id}: HTTP ${res.status}`);
}

/**
 * Deleting with Undo: the grade is hidden at once, and the DELETE goes to the server only after UNDO_DELAY_MS.
 * If the page is closed before then, the DELETE is sent right away (keepalive), as the toast said it was deleted.
 * A DELETE that fails brings the grade back and reports it in `failed`.
 */
export function usePendingDeletes(onDeleted: (id: string) => void) {
  const [pending, setPending] = useState<PendingDelete[]>([]);
  const [failed, setFailed] = useState<FailedDelete[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const pendingRef = useRef<PendingDelete[]>([]);
  pendingRef.current = pending;
  const failureKey = useRef(0);

  const commit = useCallback(
    async (item: PendingDelete) => {
      timers.current.delete(item.id);
      try {
        await sendDelete(item.id);
        onDeleted(item.id);
      } catch (err) {
        console.error('Failed to delete grade:', err);
        setFailed((prev) => [...prev, { key: ++failureKey.current, title: item.title }]);
      } finally {
        setPending((prev) => prev.filter((p) => p.id !== item.id));
      }
    },
    [onDeleted]
  );

  const remove = useCallback(
    (item: PendingDelete) => {
      if (timers.current.has(item.id)) return;
      setPending((prev) => [...prev, item]);
      timers.current.set(
        item.id,
        setTimeout(() => commit(item), UNDO_DELAY_MS)
      );
    },
    [commit]
  );

  const undo = useCallback((id: string) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setPending((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const dismissFailure = useCallback((key: number) => setFailed((prev) => prev.filter((f) => f.key !== key)), []);

  useEffect(() => {
    const flush = () => {
      for (const item of pendingRef.current) {
        if (!timers.current.has(item.id)) continue;
        clearTimeout(timers.current.get(item.id));
        timers.current.delete(item.id);
        sendDelete(item.id, true).catch(() => {});
      }
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, []);

  return { pending, failed, remove, undo, dismissFailure };
}
