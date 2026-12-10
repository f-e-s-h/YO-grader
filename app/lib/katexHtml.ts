import katex from 'katex';
import { escapeHtml } from './escapeHtml';

type RenderToString = (math: string, options: katex.KatexOptions) => string;

/**
 * Renders LaTeX with KaTeX to an HTML string. If KaTeX throws, falls back to the raw source, escaped: the result
 * goes into innerHTML and the source is model output (U6).
 */
export function renderKatexHtml(
  math: string,
  displayMode: boolean,
  render: RenderToString = katex.renderToString
): string {
  try {
    return render(math, { displayMode, throwOnError: false, output: 'htmlAndMathml', strict: false });
  } catch (err) {
    console.warn('KaTeX rendering error:', err);
    return `<span class="text-rose-600 font-mono">${escapeHtml(math)}</span>`;
  }
}
