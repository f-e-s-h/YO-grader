import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { LlmPart, LlmProvider, LlmUsage, addUsage, emptyUsage } from '../llm/types';
import { PageTile, defaultRenderOptions, documentToPageTiles, groupTilesByPage } from './pageImages';

/**
 * Reads a scanned document into text with the vision model, one request per page.
 *
 * The result is stored on disk under the SHA-256 of the file, so the same HVP is read once
 * and then reused by grading, revision grading, hints and mistake review, also after a restart.
 */

export type DocumentKind = 'hvp' | 'student' | 'exam' | 'solution';

export interface Transcript {
  sha256: string;
  kind: DocumentKind;
  /** Text of each page, in order. */
  pages: string[];
  /** Pages whose transcription was cut off (1-based). */
  problemPages: number[];
  model: string;
  createdAt: string;
}

export interface TranscribeResult {
  transcript: Transcript;
  /** Page images, present when the document was rendered in this call. */
  tiles?: PageTile[];
  usage: LlmUsage;
  fromCache: boolean;
}

/** Bump when the transcription prompt or page rendering changes, to invalidate stored transcripts. */
const TRANSCRIPT_VERSION = 1;

const transcriptCacheDir = () => path.join(process.env.DATA_DIR || path.join(process.cwd(), 'data'), 'cache', 'transcripts');

const COMMON_RULES = [
  'You transcribe one scanned page of a Finnish matriculation examination document into text. Reply with the transcription only: no introduction, no comments, no code fences.',
  '',
  'Rules:',
  '- Copy every word, number, symbol and point marking exactly as it appears. Keep the original language (Finnish or Swedish). Do not translate.',
  '- Write mathematics as LaTeX: $...$ inline and $$...$$ for an expression on its own line. Do not use backslash-parenthesis or backslash-bracket delimiters.',
  '- Write tables as markdown tables.',
  '- Start a line with "## Tehtävä N" where the page shows that task N begins (N is the task number on the page). Keep subtask labels such as 1.1, a), b) as written.',
  '- Describe each figure, graph, diagram or drawing where it appears as [FIGURE: ...], stating everything a grader needs: what it shows, axis labels and units, plotted values, marked points, arrows with their directions and labels.',
  '- Mark text you cannot read as [illegible]. Never guess a digit or a symbol you cannot see clearly.',
  '- If the page is empty, reply with [blank page].',
].join('\n');

const KIND_RULES: Record<DocumentKind, string> = {
  hvp: 'This page is from the official assessment criteria ("Hyvän vastauksen piirteet"). Point values and the conditions attached to them (for example "2 p", "enintään 7 p", "vähennetään 1 p") decide the grading: copy them exactly and keep each one next to the item it belongs to.',
  solution: 'This page is from a model solution. Copy every step and every intermediate result exactly.',
  exam: 'This page is from the examination paper. Copy each task statement completely, including given values, units and the points of each part.',
  student: [
    "This page is a candidate's own answer, possibly handwritten. It will be graded, so it must be copied exactly as written, including every mistake:",
    '- Do NOT correct, complete, simplify or tidy anything. A wrong sign, a missing factor, a missing unit or a wrong number must stay wrong. If a step is missing, it stays missing.',
    "- Keep the candidate's line order and their own task and subtask numbering.",
    '- Write struck-out work as [crossed out: ...].',
    '- If a symbol could be read in two ways, write the more likely reading followed by [unclear: other reading].',
  ].join('\n'),
};

export function transcriptionSystemPrompt(kind: DocumentKind): string {
  return `${COMMON_RULES}\n\n${KIND_RULES[kind]}`;
}

export function sha256Hex(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function cachePath(sha256: string, kind: DocumentKind, model: string): string {
  const tiles = defaultRenderOptions().tilesPerPage;
  const variant = crypto
    .createHash('sha256')
    .update(`${TRANSCRIPT_VERSION}|${kind}|${model}|${tiles}`)
    .digest('hex')
    .slice(0, 10);
  return path.join(transcriptCacheDir(), `${sha256}-${kind}-${variant}.json`);
}

export function loadCachedTranscript(sha256: string, kind: DocumentKind, model: string): Transcript | null {
  try {
    const file = cachePath(sha256, kind, model);
    if (!fs.existsSync(file)) return null;
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(parsed?.pages) ? (parsed as Transcript) : null;
  } catch {
    return null;
  }
}

function saveTranscript(t: Transcript): void {
  try {
    fs.mkdirSync(transcriptCacheDir(), { recursive: true });
    const file = cachePath(t.sha256, t.kind, t.model);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(t), 'utf8');
    fs.renameSync(tmp, file);
  } catch (err) {
    // The cache only saves repeat work; failing to write it must not fail the grading.
    console.warn('[transcribe] Could not store transcript cache:', (err as Error).message);
  }
}

/** Runs `fn` over `items` with at most `limit` running at once, keeping the input order. */
export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return results;
}

/** Removes wrappers the model sometimes adds despite the instructions. */
export function cleanPageText(raw: string): string {
  let text = raw.trim();
  const fenced = /^```[a-z]*\n([\s\S]*?)\n```$/i.exec(text);
  if (fenced) text = fenced[1].trim();
  return text
    .replace(/\\\[([\s\S]*?)\\\]/g, (_, m: string) => '$$' + m.trim() + '$$')
    .replace(/\\\(([\s\S]*?)\\\)/g, (_, m: string) => '$' + m.trim() + '$');
}

export interface TranscribeOptions {
  /** Called as pages finish, for progress display. */
  onProgress?: (done: number, total: number) => void;
  concurrency?: number;
  /** Return the rendered page images as well (needed when they are sent to the grader). */
  wantTiles?: boolean;
}

export async function transcribeDocument(
  llm: LlmProvider,
  buffer: Buffer,
  kind: DocumentKind,
  options: TranscribeOptions = {}
): Promise<TranscribeResult> {
  const sha256 = sha256Hex(buffer);
  const cached = loadCachedTranscript(sha256, kind, llm.model);
  if (cached && !options.wantTiles) {
    return { transcript: cached, usage: emptyUsage(), fromCache: true };
  }

  const tiles = await documentToPageTiles(buffer);
  if (cached) {
    return { transcript: cached, tiles, usage: emptyUsage(), fromCache: true };
  }

  const pages = groupTilesByPage(tiles);
  const usage = emptyUsage();
  const problemPages: number[] = [];
  let done = 0;
  const system = transcriptionSystemPrompt(kind);

  const texts = await mapWithConcurrency(
    pages,
    options.concurrency ?? (Number(process.env.TRANSCRIBE_CONCURRENCY) || 6),
    async (pageTiles, index) => {
      const pageNumber = index + 1;
      const layout =
        pageTiles.length === 2
          ? 'The two images are the first and second half of ONE page, in reading order. They overlap slightly: write the lines that appear in both images only once.'
          : 'The image is one page.';
      const parts: LlmPart[] = [
        ...pageTiles.map((t) => ({ type: 'image' as const, image: { mimeType: t.mimeType, data: t.data } })),
        { type: 'text', text: `${layout} Transcribe page ${pageNumber} of ${pages.length}.` },
      ];
      const result = await llm.generate({
        label: `transcribe ${kind} p${pageNumber}/${pages.length}`,
        system,
        parts,
        // Reading a page needs no deliberation: in a live comparison "none" matched "low" in accuracy
        // and was about three times faster.
        reasoning: 'none',
        maxOutputTokens: 8000,
        timeoutMs: 3 * 60 * 1000,
      });
      addUsage(usage, result.usage);
      if (result.finishReason === 'length') problemPages.push(pageNumber);
      options.onProgress?.(++done, pages.length);
      return cleanPageText(result.text);
    }
  );

  const transcript: Transcript = {
    sha256,
    kind,
    pages: texts,
    problemPages: problemPages.sort((a, b) => a - b),
    model: llm.model,
    createdAt: new Date().toISOString(),
  };
  // A transcript with cut-off pages is not stored, so the next attempt reads the document again.
  if (problemPages.length === 0) saveTranscript(transcript);
  return { transcript, tiles, usage, fromCache: false };
}

/** Joins the pages into one text with page markers the grader can cite. */
export function transcriptToText(t: Transcript): string {
  return t.pages.map((p, i) => `[Page ${i + 1}]\n${p}`).join('\n\n');
}
