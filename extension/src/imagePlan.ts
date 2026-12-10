/**
 * Pure size and quality decisions for shrinking pasted screenshots before they are sent
 * to the YO Grader server (E3). No DOM here, so node tests cover it; images.ts does the
 * actual decoding and encoding with createImageBitmap and OffscreenCanvas.
 */

/** The longest side an image is sent at. */
export const MAX_LONG_SIDE = 1600;
/** An encoded image should be at most this big (about 1.5 MB). */
export const TARGET_BYTES = 1.5 * 1024 * 1024;
/** First quality tried when re-encoding. */
export const START_QUALITY = 0.85;
/** Quality is lowered in these steps... */
export const QUALITY_STEP = 0.1;
/** ...down to this floor; below it the image is made smaller instead. */
export const MIN_QUALITY = 0.45;
/** Each extra size step scales the image by this factor. */
export const SCALE_STEP = 0.8;
/** An image is not shrunk below this long side; if it still doesn't fit, it is left out. */
export const MIN_LONG_SIDE = 480;

export interface Size {
  width: number;
  height: number;
}

/** The size an image of `width` × `height` is drawn at: long side at most `maxLongSide`, aspect ratio kept. */
export function fitWithin(width: number, height: number, maxLongSide = MAX_LONG_SIDE): Size {
  const long = Math.max(width, height);
  if (!(long > 0)) return { width: 0, height: 0 };
  const scale = Math.min(1, maxLongSide / long);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * True when the original file can be sent as it is: small enough in pixels and bytes, in a format
 * the server takes. Re-encoding such a screenshot would only blur its text.
 */
export function canSendAsIs(width: number, height: number, bytes: number, mimeType: string): boolean {
  return (
    /^image\/(png|jpeg|webp)$/.test(mimeType) &&
    Math.max(width, height) <= MAX_LONG_SIDE &&
    bytes > 0 &&
    bytes <= TARGET_BYTES
  );
}

/** One encoding try: the size drawn at and the encoder quality (0–1). */
export interface EncodeAttempt extends Size {
  quality: number;
}

/** The first encoding try for an image of `width` × `height`. */
export function firstAttempt(width: number, height: number): EncodeAttempt {
  return { ...fitWithin(width, height), quality: START_QUALITY };
}

/**
 * What to try after `previous` gave `bytes`: null when the result fits (keep it), otherwise the next try.
 * Lowers the quality first, then the size. Returns 'give-up' when the image can't be made to fit.
 */
export function nextAttempt(previous: EncodeAttempt, bytes: number): EncodeAttempt | null | 'give-up' {
  if (bytes <= TARGET_BYTES) return null;
  const quality = Math.round((previous.quality - QUALITY_STEP) * 100) / 100;
  if (quality >= MIN_QUALITY - 1e-9) return { ...previous, quality };
  const long = Math.max(previous.width, previous.height);
  const nextLong = Math.floor(long * SCALE_STEP);
  if (nextLong < MIN_LONG_SIDE) return 'give-up';
  return { ...fitWithin(previous.width, previous.height, nextLong), quality: MIN_QUALITY };
}
