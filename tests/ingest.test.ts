import fs from 'fs';
import os from 'os';
import path from 'path';
import { createCanvas } from '@napi-rs/canvas';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MODEL_PIXELS_PER_IMAGE, documentToPageTiles, groupTilesByPage, isPdf, planPageRender } from '../server/ingest/pageImages';
import { cleanPageText, mapWithConcurrency, transcribeDocument, transcriptToText } from '../server/ingest/transcribe';
import { LlmProvider, LlmRequest } from '../server/llm/types';

const SAMPLE_PDF = path.join(__dirname, '..', 'eval', 'cases', 'sample-math', 'hvp.pdf');

let dataDir: string;
beforeAll(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yo-grader-test-'));
  process.env.DATA_DIR = dataDir;
});
afterAll(() => {
  delete process.env.DATA_DIR;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

function fakeLlm(reply: (request: LlmRequest) => string, finishReason = 'stop') {
  const requests: LlmRequest[] = [];
  const llm: LlmProvider = {
    name: 'fake',
    model: 'fake-model',
    async generate(request) {
      requests.push(request);
      return {
        text: reply(request),
        finishReason,
        model: 'fake-model',
        usage: { inputTokens: 10, cachedInputTokens: 0, outputTokens: 5, estimatedCostUsd: 0.001, calls: 1 },
      };
    },
  };
  return { llm, requests };
}

describe('planPageRender', () => {
  it('fits a whole A4 page into the model pixel budget', () => {
    const plan = planPageRender(595, 842, 1, MODEL_PIXELS_PER_IMAGE);
    expect(plan.tiles).toHaveLength(1);
    const { w, h } = plan.tiles[0];
    expect(Math.abs(w * h - MODEL_PIXELS_PER_IMAGE) / MODEL_PIXELS_PER_IMAGE).toBeLessThan(0.01);
  });

  it('cuts a portrait page into two overlapping halves that cover it fully', () => {
    const plan = planPageRender(595, 842, 2, MODEL_PIXELS_PER_IMAGE);
    const [top, bottom] = plan.tiles;
    const pageHeight = Math.round(842 * plan.scale);
    expect(top.y).toBe(0);
    expect(bottom.y + bottom.h).toBe(pageHeight);
    expect(top.h).toBeGreaterThan(bottom.y); // overlap
    expect(Math.abs(top.w * top.h - MODEL_PIXELS_PER_IMAGE) / MODEL_PIXELS_PER_IMAGE).toBeLessThan(0.01);
    // Two halves give the page about 1.36x the linear resolution of a single image.
    expect(plan.scale / planPageRender(595, 842, 1, MODEL_PIXELS_PER_IMAGE).scale).toBeGreaterThan(1.3);
  });

  it('cuts a landscape page left/right and never exceeds 4096 px', () => {
    const plan = planPageRender(842, 595, 2, MODEL_PIXELS_PER_IMAGE);
    expect(plan.tiles[0].x).toBe(0);
    expect(plan.tiles[1].x).toBeGreaterThan(0);
    const huge = planPageRender(100, 20000, 1, 50_000_000);
    expect(Math.max(huge.tiles[0].w, huge.tiles[0].h)).toBeLessThanOrEqual(4096);
  });
});

describe('documentToPageTiles', () => {
  it('renders every page of a scanned PDF to JPEG tiles in reading order', async () => {
    const pdf = fs.readFileSync(SAMPLE_PDF);
    expect(isPdf(pdf)).toBe(true);
    const tiles = await documentToPageTiles(pdf, { tilesPerPage: 2 });
    expect(tiles.map((t) => `${t.page}.${t.tile}`)).toEqual(['1.1', '1.2', '2.1', '2.2']);
    for (const t of tiles) {
      expect(t.data.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff])); // JPEG magic
      expect(t.width).toBeGreaterThan(1000);
    }
    expect(groupTilesByPage(tiles)).toHaveLength(2);
  });

  it('accepts a photo, does not enlarge it, and rejects documents over the page limit', async () => {
    const canvas = createCanvas(400, 600);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 400, 600);
    const png = canvas.toBuffer('image/png');
    expect(isPdf(png)).toBe(false);
    const tiles = await documentToPageTiles(png, { tilesPerPage: 1 });
    expect(tiles).toHaveLength(1);
    expect([tiles[0].width, tiles[0].height]).toEqual([400, 600]);
    await expect(documentToPageTiles(fs.readFileSync(SAMPLE_PDF), { maxPages: 1 })).rejects.toThrow(/2 pages/);
  });
});

describe('transcribeDocument', () => {
  it('reads each page once, sends both halves of a page together, and reuses the stored transcript', async () => {
    const pdf = fs.readFileSync(SAMPLE_PDF);
    const { llm, requests } = fakeLlm((r) => `text of ${r.label}`);

    const first = await transcribeDocument(llm, pdf, 'hvp');
    expect(first.fromCache).toBe(false);
    expect(first.transcript.pages).toEqual(['text of transcribe hvp p1/2', 'text of transcribe hvp p2/2']);
    expect(requests).toHaveLength(2);
    expect(requests[0].parts.filter((p) => p.type === 'image')).toHaveLength(2);
    expect(requests[0].reasoning).toBe('none');
    expect(first.usage.calls).toBe(2);
    expect(transcriptToText(first.transcript)).toContain('[Page 2]\ntext of transcribe hvp p2/2');

    const second = await transcribeDocument(llm, pdf, 'hvp');
    expect(second.fromCache).toBe(true);
    expect(second.usage.calls).toBe(0);
    expect(requests).toHaveLength(2);

    // Images can still be requested for a cached transcript without calling the model again.
    const withTiles = await transcribeDocument(llm, pdf, 'hvp', { wantTiles: true });
    expect(withTiles.tiles).toHaveLength(4);
    expect(requests).toHaveLength(2);
  });

  it('keeps separate transcripts per document kind and uses stricter rules for the candidate answer', async () => {
    const pdf = fs.readFileSync(SAMPLE_PDF);
    const { llm, requests } = fakeLlm(() => 'x');
    await transcribeDocument(llm, pdf, 'student');
    expect(requests).toHaveLength(2);
    expect(requests[0].system).toContain('Do NOT correct');
  });

  it('does not store a transcript with cut-off pages', async () => {
    const canvas = createCanvas(300, 300);
    const png = canvas.toBuffer('image/png');
    const { llm, requests } = fakeLlm(() => 'partial', 'length');
    const result = await transcribeDocument(llm, png, 'exam');
    expect(result.transcript.problemPages).toEqual([1]);
    await transcribeDocument(llm, png, 'exam');
    expect(requests).toHaveLength(2);
  });
});

describe('helpers', () => {
  it('normalizes math delimiters and removes code fences', () => {
    expect(cleanPageText('```markdown\nA \\(x^2\\) and \\[ y = 1 \\]\n```')).toBe('A $x^2$ and $$y = 1$$');
  });
  it('limits concurrency and keeps order', async () => {
    let running = 0;
    let peak = 0;
    const out = await mapWithConcurrency([5, 1, 3, 2, 4], 2, async (n) => {
      peak = Math.max(peak, ++running);
      await new Promise((r) => setTimeout(r, n));
      running--;
      return n * 10;
    });
    expect(out).toEqual([50, 10, 30, 20, 40]);
    expect(peak).toBe(2);
  });
});
