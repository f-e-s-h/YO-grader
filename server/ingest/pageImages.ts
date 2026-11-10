import { Canvas, createCanvas, loadImage } from '@napi-rs/canvas';

/**
 * Turns an uploaded document (PDF or photo) into JPEG images a vision model can read.
 *
 * Every PDF is treated as a scan: pages are rendered to pixels and no embedded text is used.
 *
 * DeepSeek resizes each image to roughly 1300×1300 pixels in total, whatever its original size
 * (see the Vision guide, "Token Usage"). A full A4 page therefore reaches the model at about
 * 130 dpi, however sharply it was rendered. To give small print and handwriting more pixels, a page
 * can be cut into two overlapping halves ("tiles"), each of which gets the full pixel budget.
 */

export interface PageTile {
  /** 1-based page number in the source document. */
  page: number;
  /** 1-based tile index within the page, reading order. */
  tile: number;
  tilesInPage: number;
  mimeType: 'image/jpeg';
  data: Buffer;
  width: number;
  height: number;
}

export interface RenderOptions {
  /** 1 = whole page per image, 2 = two overlapping halves per page. */
  tilesPerPage?: 1 | 2;
  /** Pixel budget per image. Defaults to what the model keeps after its own resize. */
  targetPixels?: number;
  jpegQuality?: number;
  /** Refuse documents with more pages than this. */
  maxPages?: number;
}

/** Pixels the vision model keeps per image after its own downscaling. */
export const MODEL_PIXELS_PER_IMAGE = 1300 * 1300;
/** Share of the page each half repeats, so a line cut by the seam is whole in one of the halves. */
const TILE_OVERLAP = 0.08;
/** The API rejects images above 4096 px per side when a request carries 15 or more images. */
const MAX_SIDE = 4096;

export function isPdf(buffer: Buffer): boolean {
  return buffer.subarray(0, 1024).includes('%PDF-');
}

export function defaultRenderOptions(): Required<RenderOptions> {
  const tiles = Number(process.env.PAGE_TILES) === 1 ? 1 : 2;
  return {
    tilesPerPage: tiles,
    targetPixels: MODEL_PIXELS_PER_IMAGE,
    jpegQuality: 85,
    maxPages: Number(process.env.MAX_DOCUMENT_PAGES) || 120,
  };
}

/**
 * Size at which to draw a page so that each tile lands on the pixel budget.
 * Exported for tests.
 */
export function planPageRender(
  width: number,
  height: number,
  tilesPerPage: 1 | 2,
  targetPixels: number,
  maxScale = Infinity
): { scale: number; tiles: { x: number; y: number; w: number; h: number }[] } {
  const shareOfPage = tilesPerPage === 1 ? 1 : 0.5 + TILE_OVERLAP / 2;
  let scale = Math.sqrt(targetPixels / shareOfPage / (width * height));
  scale = Math.min(scale, MAX_SIDE / Math.max(width, height), maxScale);
  const W = Math.max(1, Math.round(width * scale));
  const H = Math.max(1, Math.round(height * scale));
  if (tilesPerPage === 1) {
    return { scale, tiles: [{ x: 0, y: 0, w: W, h: H }] };
  }
  // Cut across the longer side: top/bottom for portrait pages, left/right for landscape.
  if (H >= W) {
    const h = Math.round(H * shareOfPage);
    return { scale, tiles: [{ x: 0, y: 0, w: W, h }, { x: 0, y: H - h, w: W, h }] };
  }
  const w = Math.round(W * shareOfPage);
  return { scale, tiles: [{ x: 0, y: 0, w, h: H }, { x: W - w, y: 0, w, h: H }] };
}

function cutTiles(
  source: Canvas,
  plan: ReturnType<typeof planPageRender>,
  page: number,
  quality: number
): PageTile[] {
  return plan.tiles.map((t, i) => {
    const out = createCanvas(t.w, t.h);
    out.getContext('2d').drawImage(source, t.x, t.y, t.w, t.h, 0, 0, t.w, t.h);
    return {
      page,
      tile: i + 1,
      tilesInPage: plan.tiles.length,
      mimeType: 'image/jpeg' as const,
      data: out.toBuffer('image/jpeg', quality),
      width: t.w,
      height: t.h,
    };
  });
}

async function renderPdf(buffer: Buffer, opts: Required<RenderOptions>): Promise<PageTile[]> {
  // pdf.js is ESM-only; a dynamic import keeps the CommonJS server bundle loadable.
  const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    isEvalSupported: false,
    verbosity: 0,
  });
  const doc = await loadingTask.promise;

  try {
    if (doc.numPages > opts.maxPages) {
      throw new Error(`The document has ${doc.numPages} pages; the limit is ${opts.maxPages}.`);
    }
    const tiles: PageTile[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const plan = planPageRender(base.width, base.height, opts.tilesPerPage, opts.targetPixels);
      const viewport = page.getViewport({ scale: plan.scale });
      const canvas = createCanvas(Math.round(viewport.width), Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas: canvas as any, canvasContext: ctx as any, viewport }).promise;
      tiles.push(...cutTiles(canvas, plan, n, opts.jpegQuality));
      page.cleanup();
    }
    return tiles;
  } finally {
    await loadingTask.destroy();
  }
}

async function renderImage(buffer: Buffer, opts: Required<RenderOptions>): Promise<PageTile[]> {
  const image = await loadImage(buffer);
  // Photos are never enlarged: upscaling adds bytes, not information.
  const plan = planPageRender(image.width, image.height, opts.tilesPerPage, opts.targetPixels, 1);
  const canvas = createCanvas(Math.round(image.width * plan.scale), Math.round(image.height * plan.scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return cutTiles(canvas, plan, 1, opts.jpegQuality);
}

/** Renders every page of a PDF, or a single photo, into model-ready JPEG tiles in reading order. */
export async function documentToPageTiles(buffer: Buffer, options: RenderOptions = {}): Promise<PageTile[]> {
  const opts = { ...defaultRenderOptions(), ...options };
  return isPdf(buffer) ? renderPdf(buffer, opts) : renderImage(buffer, opts);
}

/** Groups tiles by page, preserving order. */
export function groupTilesByPage(tiles: PageTile[]): PageTile[][] {
  const pages = new Map<number, PageTile[]>();
  for (const t of tiles) {
    if (!pages.has(t.page)) pages.set(t.page, []);
    pages.get(t.page)!.push(t);
  }
  return [...pages.keys()].sort((a, b) => a - b).map((p) => pages.get(p)!);
}
