/**
 * Finlandica, the YO Grader app's typeface, for the panel and the Options page. Registered once per document
 * from the embedded bytes (`fontData.ts`) under its own family name, so it never touches the page's own fonts.
 * Where the FontFace API fails, the panel keeps the system font.
 */
import { FINLANDICA_WOFF2_BASE64 } from './fontData';

export const FONT_FAMILY_NAME = 'YO Grader Finlandica';
export const FONT_STACK = `'${FONT_FAMILY_NAME}', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;

const registered = new WeakSet<Document>();

export function registerFont(doc: Document = document): void {
  if (registered.has(doc)) return;
  registered.add(doc);
  try {
    const binary = atob(FINLANDICA_WOFF2_BASE64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const face = new FontFace(FONT_FAMILY_NAME, bytes.buffer, { weight: '100 900', style: 'normal' });
    doc.fonts.add(face);
    face.load().catch(() => {});
  } catch {
    // An old browser or a locked-down page: the system font it is.
  }
}
