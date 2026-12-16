import { SyncResponse, SyncStatus } from '@contract/types';

export type SyncResult = { ok: true; status: SyncStatus } | { ok: false; error: string };

/** Reads a sync route's reply: the status, or the server's error message (or the HTTP status). */
export function readSyncResponse(httpStatus: number, body: unknown): SyncResult {
  const data = body as Partial<Extract<SyncResponse, { success: true }>> | null;
  if (data && data.success === true && data.status && typeof data.status === 'object') {
    const s = data.status;
    return {
      ok: true,
      status: {
        ...s,
        enabled: s.enabled === true,
        devices: Array.isArray(s.devices) ? s.devices : [],
        candidates: Array.isArray(s.candidates) ? s.candidates : [],
        deviceName: typeof s.deviceName === 'string' ? s.deviceName : '',
      },
    };
  }
  const error =
    data && typeof (data as { error?: unknown }).error === 'string' ? (data as { error: string }).error : '';
  return { ok: false, error: error || `HTTP ${httpStatus}` };
}

/** Calls a sync route (`GET /api/sync`, `POST /api/sync/enable|now|disable`). Never throws. */
export async function callSync(
  route: 'status' | 'enable' | 'now' | 'disable',
  body?: { folder: string }
): Promise<SyncResult> {
  try {
    const res = await fetch(route === 'status' ? '/api/sync' : `/api/sync/${route}`, {
      method: route === 'status' ? 'GET' : 'POST',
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
    return readSyncResponse(res.status, json);
  } catch (error: any) {
    return { ok: false, error: error?.message || 'Network error' };
  }
}

/** The other computers, newest update first (this computer first of all). */
export function sortDevices(status: SyncStatus): SyncStatus['devices'] {
  return [...status.devices].sort(
    (a, b) => Number(b.current) - Number(a.current) || b.updatedAt.localeCompare(a.updatedAt)
  );
}
