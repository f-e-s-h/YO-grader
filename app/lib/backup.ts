import { ExportFile, ImportResponse } from '@contract/types';

/** The name of a downloaded backup file: yo-grader-backup-2026-12-14.json (local date). */
export function backupFileName(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `yo-grader-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

export type BackupReadError = 'not_json' | 'not_backup' | 'unsupported_version';

/**
 * Checks a file chosen for import before it is sent, so a wrong file gets a clear message without a request. The
 * server validates every grade again (T9); this only checks the outer shape.
 */
export function readBackupFile(text: string): { ok: true; file: ExportFile } | { ok: false; error: BackupReadError } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'not_json' };
  }
  if (!data || typeof data !== 'object' || !Array.isArray((data as ExportFile).revisions)) {
    return { ok: false, error: 'not_backup' };
  }
  if ((data as ExportFile).version !== 1) return { ok: false, error: 'unsupported_version' };
  return { ok: true, file: data as ExportFile };
}

export type ImportResult = { ok: true; added: number; replaced: number; kept: number } | { ok: false; error: string };

/** Reads a `POST /api/import` reply: the counts, or the server's error message (or the HTTP status). */
export function readImportResponse(status: number, body: unknown): ImportResult {
  const data = body as Partial<ImportResponse> | null;
  if (data && data.success === true) {
    const count = (key: 'added' | 'replaced' | 'kept') => {
      const value = (data as Record<string, unknown>)[key];
      return typeof value === 'number' && Number.isFinite(value) ? value : 0;
    };
    return { ok: true, added: count('added'), replaced: count('replaced'), kept: count('kept') };
  }
  const message =
    data && typeof (data as { error?: unknown }).error === 'string' ? (data as { error: string }).error : '';
  return { ok: false, error: message || `HTTP ${status}` };
}
