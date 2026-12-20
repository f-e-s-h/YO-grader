import { HealthResponse, UpdateResponse, UpdateStatus } from '@contract/types';

/**
 * T11: the app half of the self-update. Pure helpers (tested) plus the fetch calls; the banner and the Setup page's
 * Updates card use them through `hooks/useUpdater.ts`.
 */

export type UpdateResult =
  { ok: true; status: UpdateStatus; restarting: boolean } | { ok: false; error: string; httpStatus: number };

export type UpdateRoute = 'status' | 'check' | 'install' | 'rollback' | 'acknowledge' | 'settings';

/** Reads an update route's reply: the status, or the server's error message (or the HTTP status). */
export function readUpdateResponse(httpStatus: number, body: unknown): UpdateResult {
  const data = body as Partial<Extract<UpdateResponse, { success: true }>> | null;
  if (data && data.success === true && data.status && typeof data.status === 'object') {
    const s = data.status;
    return {
      ok: true,
      restarting: data.restarting === true,
      status: {
        ...s,
        current: typeof s.current === 'string' ? s.current : '',
        installKind: s.installKind === 'portable' ? 'portable' : 'source',
        state: s.state ?? 'idle',
        autoInstallFixes: s.autoInstallFixes !== false,
        checkEnabled: s.checkEnabled === true,
      },
    };
  }
  const error =
    data && typeof (data as { error?: unknown }).error === 'string' ? (data as { error: string }).error : '';
  return { ok: false, error: error || `HTTP ${httpStatus}`, httpStatus };
}

const ROUTES: Record<UpdateRoute, { method: string; path: string }> = {
  status: { method: 'GET', path: '/api/update' },
  check: { method: 'POST', path: '/api/update/check' },
  install: { method: 'POST', path: '/api/update/install' },
  rollback: { method: 'POST', path: '/api/update/rollback' },
  acknowledge: { method: 'POST', path: '/api/update/acknowledge' },
  settings: { method: 'PUT', path: '/api/update/settings' },
};

/** Calls an update route. Never throws. A server from before 0.4.0 has no update routes: a 404 result. */
export async function callUpdate(route: UpdateRoute, body?: { autoInstallFixes: boolean }): Promise<UpdateResult> {
  const { method, path } = ROUTES[route];
  try {
    const res = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      // Not JSON: fall back to the status.
    }
    return readUpdateResponse(res.status, json);
  } catch (error: any) {
    return { ok: false, error: error?.message || 'Network error', httpStatus: 0 };
  }
}

/** What the banner under the header shows. */
export type Banner =
  | { kind: 'none' }
  /** A feature update, or a fix while "Install fixes automatically" is off: the Update button. */
  | { kind: 'available'; version: string; updateKind: 'fix' | 'feature'; notes?: string; url: string }
  /** A fix is downloaded and installs at the next start by itself; Restart now installs it at once. */
  | { kind: 'fixReady'; version: string; notes?: string; url: string }
  | { kind: 'justUpdated'; from: string; to: string; url?: string }
  | { kind: 'rolledBack'; from: string; to: string };

/**
 * The banner for a status. `dismissed` holds versions the student closed the banner for in this session (an update
 * that is "available" or "ready" comes back at the next visit; "updated" and "went back" are acknowledged on the
 * server instead).
 */
export function bannerFor(status: UpdateStatus | null, dismissed: ReadonlySet<string> = new Set()): Banner {
  if (!status || status.installKind !== 'portable') return { kind: 'none' };
  if (status.rolledBack) return { kind: 'rolledBack', from: status.rolledBack.from, to: status.rolledBack.to };
  if (status.justUpdated) {
    const { from, to } = status.justUpdated;
    return { kind: 'justUpdated', from, to, url: status.releasesUrl && `${status.releasesUrl}/tag/v${to}` };
  }
  const latest = status.latest;
  if (!latest || dismissed.has(latest.version)) return { kind: 'none' };
  const staged = status.staged?.version === latest.version ? status.staged : undefined;
  if (staged?.kind === 'fix' && staged.appliesOnStart) {
    return { kind: 'fixReady', version: latest.version, notes: latest.notes, url: latest.url };
  }
  return { kind: 'available', version: latest.version, updateKind: latest.kind, notes: latest.notes, url: latest.url };
}

/** True while the server is looking for or downloading an update, so the app asks again soon. */
export const isBusy = (status: UpdateStatus | null) => status?.state === 'checking' || status?.state === 'downloading';

/**
 * After Update now or Go back: waits until `GET /api/health` reports `target` (the server restarted on the new
 * version). False after `timeoutMs`. `getVersion` is injectable for tests.
 */
export async function waitForVersion(
  target: string,
  {
    timeoutMs = 90_000,
    intervalMs = 1000,
    getVersion = fetchHealthVersion,
    sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
    now = () => Date.now(),
  }: {
    timeoutMs?: number;
    intervalMs?: number;
    getVersion?: () => Promise<string | null>;
    sleep?: (ms: number) => Promise<void>;
    now?: () => number;
  } = {}
): Promise<boolean> {
  const end = now() + timeoutMs;
  while (now() < end) {
    await sleep(intervalMs);
    if ((await getVersion().catch(() => null)) === target) return true;
  }
  return false;
}

async function fetchHealthVersion(): Promise<string | null> {
  const res = await fetch('/api/health', { cache: 'no-store' });
  if (!res.ok) return null;
  const body = (await res.json()) as Partial<HealthResponse>;
  return typeof body.version === 'string' ? body.version : null;
}

/** The first `maxLines` non-empty lines of release notes, for the banner; the Setup page shows them all. */
export function shortNotes(notes: string | undefined, maxLines = 3): string[] {
  if (!notes) return [];
  return notes
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-*]\s+/, '').trim())
    .filter((line) => line && !line.startsWith('#') && !/^\*\*Full Changelog\*\*/i.test(line))
    .slice(0, maxLines);
}
