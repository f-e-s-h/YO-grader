/**
 * Loads the student's pasted screenshots and shrinks them before they are sent (E3):
 * long side at most 1600 px, re-encoded as WebP (JPEG where WebP can't be encoded),
 * quality and then size lowered until each is under about 1.5 MB. The decisions are in
 * imagePlan.ts; this file only decodes and encodes, with createImageBitmap and OffscreenCanvas.
 */
import { canSendAsIs, EncodeAttempt, firstAttempt, nextAttempt } from './imagePlan';

export interface AnswerImage {
  mimeType: string;
  dataBase64: string;
}

export const MAX_IMAGES = 8;
/** Files bigger than this are not even decoded. */
const MAX_SOURCE_BYTES = 40 * 1024 * 1024;

export async function blobToBase64(blob: Blob): Promise<string> {
  const dataUrl: string = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return dataUrl.slice(dataUrl.indexOf(',') + 1);
}

let encoderType: Promise<'image/webp' | 'image/jpeg'> | null = null;

/** WebP if this browser can encode it (convertToBlob falls back to PNG when it can't), else JPEG. */
function outputType(): Promise<'image/webp' | 'image/jpeg'> {
  encoderType ??= (async () => {
    try {
      const canvas = new OffscreenCanvas(1, 1);
      canvas.getContext('2d'); // convertToBlob needs a rendering context
      const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.8 });
      return blob.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
    } catch {
      return 'image/jpeg';
    }
  })();
  return encoderType;
}

async function encode(bitmap: ImageBitmap, attempt: EncodeAttempt, type: string): Promise<Blob> {
  const canvas = new OffscreenCanvas(attempt.width, attempt.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2d context');
  // Screenshots may be transparent; JPEG has no alpha, so draw them on white.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, attempt.width, attempt.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, attempt.width, attempt.height);
  return canvas.convertToBlob({ type, quality: attempt.quality });
}

/**
 * Returns the image to send for `blob`: the original when it already fits, otherwise a smaller
 * re-encoded copy. Null when it can't be decoded or made small enough.
 */
export async function shrinkImage(blob: Blob): Promise<{ blob: Blob; mimeType: string } | null> {
  const mimeType = blob.type.split(';')[0];
  if (!/^image\/(png|jpeg|webp|gif)$/.test(mimeType) || blob.size > MAX_SOURCE_BYTES) return null;
  const bitmap = await createImageBitmap(blob);
  try {
    if (canSendAsIs(bitmap.width, bitmap.height, blob.size, mimeType)) return { blob, mimeType };
    const type = await outputType();
    let attempt: EncodeAttempt = firstAttempt(bitmap.width, bitmap.height);
    for (let i = 0; i < 20; i++) {
      const encoded = await encode(bitmap, attempt, type);
      const next = nextAttempt(attempt, encoded.size);
      if (next === null) return { blob: encoded, mimeType: type };
      if (next === 'give-up') return null;
      attempt = next;
    }
    return null;
  } finally {
    bitmap.close();
  }
}

export interface LoadedImages {
  /** The screenshots to send, in answer order. */
  images: AnswerImage[];
  /** E4: how many were left out: not loadable, not shrinkable, or after the first `MAX_IMAGES`. */
  skipped: number;
}

/** Pasted screenshots are same-origin (/ktp/authorized/screenshot/...), so the session cookie applies. */
export async function loadImages(srcs: string[], signal?: AbortSignal): Promise<LoadedImages> {
  const images: AnswerImage[] = [];
  for (const src of srcs.slice(0, MAX_IMAGES)) {
    if (signal?.aborted) break;
    try {
      const response = await fetch(new URL(src, location.href), { credentials: 'include', signal });
      if (!response.ok) continue;
      const shrunk = await shrinkImage(await response.blob());
      if (!shrunk) continue;
      images.push({ mimeType: shrunk.mimeType, dataBase64: await blobToBase64(shrunk.blob) });
    } catch {
      // A screenshot that can't be read is left out and counted; the text says "[kuva N]" where it was.
    }
  }
  return { images, skipped: srcs.length - images.length };
}
