import { BugReportRequest, BugReportResponse } from '@contract/types';

export type BugReportResult = { ok: true; reportText: string; file: string } | { ok: false; error: string };

/** Reads a `POST /api/bug-report` reply: the saved text and file, or the server's error (or the HTTP status). */
export function readBugReportResponse(status: number, body: unknown): BugReportResult {
  const data = body as Partial<Extract<BugReportResponse, { success: true }>> | null;
  if (data && data.success === true && typeof data.reportText === 'string') {
    return { ok: true, reportText: data.reportText, file: typeof data.file === 'string' ? data.file : '' };
  }
  const error =
    data && typeof (data as { error?: unknown }).error === 'string' ? (data as { error: string }).error : '';
  return { ok: false, error: error || `HTTP ${status}` };
}

/** Sends a problem report to the server, which saves it to `data/bug-reports.txt`. Never throws. */
export async function sendBugReport(request: BugReportRequest): Promise<BugReportResult> {
  try {
    const res = await fetch('/api/bug-report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      // Not JSON: fall back to the status.
    }
    return readBugReportResponse(res.status, body);
  } catch (error: any) {
    return { ok: false, error: error?.message || 'Network error' };
  }
}
