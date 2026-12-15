import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import type { BugReportContext, BugReportRequest, BugReportResponse } from '@contract/types';
import { formatDebugInfo } from '@domain/debugInfo';
import type { RevisionStore } from '../storage';
import { APP_VERSION } from '../version';

/** Where reports go: one text file, newest last, so it opens in Notepad and can be pasted or sent whole. */
export const BUG_REPORTS_FILE = path.join(process.cwd(), 'data', 'bug-reports.txt');

export const MAX_NOTE_LENGTH = 5000;
const MAX_CONTEXT_LENGTH = 2000;
const SEPARATOR = '='.repeat(72);

/** The request body as a `BugReportRequest`, or a message for the 400. Context fields are optional strings. */
export function parseBugReportBody(body: any): BugReportRequest | string {
  if (!body || typeof body !== 'object') return 'The body must be a JSON object.';
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  if (!note) return 'Write what went wrong (note).';
  if (note.length > MAX_NOTE_LENGTH) return `The note is too long (at most ${MAX_NOTE_LENGTH} characters).`;
  if (body.source !== 'app' && body.source !== 'panel') return "source must be 'app' or 'panel'.";
  if (body.revisionId !== undefined && typeof body.revisionId !== 'string') return 'revisionId must be a string.';

  const context: BugReportContext = {};
  const raw = body.context && typeof body.context === 'object' ? body.context : {};
  for (const key of ['pageUrl', 'extensionVersion', 'error', 'uiLanguage'] as const) {
    if (typeof raw[key] === 'string' && raw[key].trim()) context[key] = raw[key].trim().slice(0, MAX_CONTEXT_LENGTH);
  }
  return {
    note,
    source: body.source,
    ...(body.revisionId?.trim() ? { revisionId: body.revisionId.trim() } : {}),
    ...(Object.keys(context).length ? { context } : {}),
  };
}

/** `data/bug-reports.txt` as the person sees it (relative to the app folder when inside it). */
function displayPath(file: string): string {
  const relative = path.relative(process.cwd(), file);
  return (relative && !relative.startsWith('..') ? relative : file).split(path.sep).join('/');
}

/**
 * `POST /api/bug-report`: appends the note and the grade's debug info (`formatDebugInfo`) to the reports file and
 * returns the saved text, for the app and the panel to copy. An unknown grade id still saves the note, with a line
 * saying the grade wasn't found. Appends go one at a time, so two reports never interleave.
 */
export function bugReportRouter(store: RevisionStore, file: string = BUG_REPORTS_FILE): Router {
  const router = Router();
  let queue: Promise<unknown> = Promise.resolve();

  router.post('/api/bug-report', async (req, res) => {
    const request = parseBugReportBody(req.body);
    if (typeof request === 'string') {
      const body: BugReportResponse = { success: false, error: request };
      return res.status(400).json(body);
    }
    try {
      const grade = request.revisionId
        ? (await store.getRevisions()).find((r) => r.id === request.revisionId)
        : undefined;
      let reportText = formatDebugInfo(grade, {
        note: request.note,
        source: request.source,
        reportedAt: new Date().toISOString(),
        appVersion: APP_VERSION,
        context: request.context,
      });
      if (request.revisionId && !grade) {
        reportText = reportText.replace(
          '(No saved grade attached.)',
          `(Grade ${request.revisionId} was not found: deleted, or never saved.)`
        );
      }

      const write = queue.then(async () => {
        await fs.promises.mkdir(path.dirname(file), { recursive: true });
        await fs.promises.appendFile(file, `${SEPARATOR}\n${reportText}\n`, 'utf8');
      });
      queue = write.catch(() => undefined);
      await write;

      console.log(`Problem report saved to ${displayPath(file)}`);
      const body: BugReportResponse = { success: true, reportText, file: displayPath(file) };
      res.json(body);
    } catch (error: any) {
      console.error('Error saving a problem report:', error);
      res.status(500).json({ success: false, error: `Could not save the report: ${error.message}` });
    }
  });

  return router;
}
