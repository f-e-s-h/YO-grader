import { useCallback, useEffect, useRef, useState } from 'react';
import { RevisionGradingResult } from '@contract/types';
import { watchGrades } from '../lib/liveEvents';

/**
 * loading: the first load is running (show a skeleton).
 * error:   the first load failed; there is nothing to show (show the error banner, not the empty state).
 * ready:   grades loaded at least once. A later refresh that fails sets `refreshFailed` and keeps the old grades.
 */
export type LoadStatus = 'loading' | 'error' | 'ready';

async function fetchRevisions(): Promise<RevisionGradingResult[]> {
  const res = await fetch('/api/revisions');
  if (!res.ok) throw new Error(`GET /api/revisions: HTTP ${res.status}`);
  const data = await res.json();
  if (!data?.success || !Array.isArray(data.revisions)) throw new Error('GET /api/revisions: unexpected response');
  return data.revisions;
}

export function useGrades() {
  const [grades, setGrades] = useState<RevisionGradingResult[]>([]);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const loadedOnce = useRef(false);
  const latestRequest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latestRequest.current;
    try {
      const revisions = await fetchRevisions();
      if (request !== latestRequest.current) return;
      loadedOnce.current = true;
      setGrades(revisions);
      setStatus('ready');
      setRefreshFailed(false);
    } catch (err) {
      if (request !== latestRequest.current) return;
      console.error('Failed to load grades:', err);
      if (loadedOnce.current) setRefreshFailed(true);
      else setStatus('error');
    }
  }, []);

  const retry = useCallback(async () => {
    setRetrying(true);
    await load();
    setRetrying(false);
  }, [load]);

  // T21: the server says when the grades changed. The refresh on focus (switching back to the tab or the window both
  // fire it) stays for an older server and a lost connection.
  useEffect(() => {
    load();
    window.addEventListener('focus', load);
    const stopWatching = watchGrades(load);
    return () => {
      window.removeEventListener('focus', load);
      stopWatching();
    };
  }, [load]);

  /** Drops a grade locally after the server deleted it. */
  const removeLocal = useCallback((id: string) => setGrades((prev) => prev.filter((g) => g.id !== id)), []);

  /** Puts a changed grade, or the one that took its place, in the list (newest first, as the server sends it). */
  const replaceLocal = useCallback((saved: RevisionGradingResult, replacedId: string) => {
    setGrades((prev) =>
      [saved, ...prev.filter((g) => g.id !== saved.id && g.id !== replacedId)].sort(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
      )
    );
  }, []);

  return { grades, status, refreshFailed, retrying, retry, removeLocal, replaceLocal };
}
