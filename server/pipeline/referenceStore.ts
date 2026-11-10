import fs from 'fs';
import path from 'path';

/**
 * Remembers which assessment-criteria document (by SHA-256) belongs to which exam, so that
 * revision grading and hints can reuse an HVP uploaded earlier without a new upload.
 * Stored on disk next to the transcript cache, so it survives a server restart.
 */

interface ReferenceIndex {
  byExamKey: Record<string, string>;
  byExamId: Record<string, string>;
}

const indexFile = () =>
  path.join(process.env.DATA_DIR || path.join(process.cwd(), 'data'), 'cache', 'references.json');

function readIndex(): ReferenceIndex {
  try {
    const parsed = JSON.parse(fs.readFileSync(indexFile(), 'utf8'));
    return { byExamKey: parsed?.byExamKey || {}, byExamId: parsed?.byExamId || {} };
  } catch {
    return { byExamKey: {}, byExamId: {} };
  }
}

export interface ReferenceQuery {
  examKey?: string;
  examId?: string;
}

export function rememberReference(query: ReferenceQuery, hvpSha256: string): void {
  if (!query.examKey && !query.examId) return;
  const index = readIndex();
  if (query.examKey) index.byExamKey[query.examKey] = hvpSha256;
  if (query.examId) index.byExamId[query.examId] = hvpSha256;
  try {
    const file = indexFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(index, null, 2), 'utf8');
    fs.renameSync(tmp, file);
  } catch (err) {
    console.warn('[references] Could not store the reference index:', (err as Error).message);
  }
}

/** SHA-256 of the HVP known for this exam; the exam id is more specific than the exam key. */
export function findReference(query: ReferenceQuery): string | undefined {
  const index = readIndex();
  return (query.examId && index.byExamId[query.examId]) || (query.examKey && index.byExamKey[query.examKey]) || undefined;
}
