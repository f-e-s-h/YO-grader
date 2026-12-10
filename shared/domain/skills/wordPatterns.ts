/**
 * Word-start matching for skill inference (S1).
 *
 * JavaScript's `\b` treats only [A-Za-z0-9_] as word characters, so `\bderivaat` matches, but
 * `\bääriarvo` never does (ä/ö are not word characters to `\b`), and `\bintegraali\b` misses
 * the inflected "integraalin". Finnish words take case endings, so stems must match as prefixes.
 *
 * `wordStart(...)` builds one case-insensitive regular expression in which every alternative has
 * to start a word: it is preceded by the start of the text or by a character that is not a letter
 * or digit (a space, `_`, `-`, punctuation or markdown such as `**`). The alternative may then
 * continue with any letters, so "integraal" matches "integraalin" and "integraalilaskenta", but
 * "sini" does not match inside "kosini" or "funktiosi".
 *
 * An alternative that ends in `$w` must also end the word (the `$w` is replaced by a negative
 * lookahead for a letter or digit). Use it for short or common words that would otherwise match
 * too eagerly as prefixes ("current" vs "currently", "teho" vs "tehokkaasti").
 */
const LETTER_OR_DIGIT = '[\\p{L}\\p{N}]';

export function wordStart(...alternatives: string[]): RegExp {
  const body = alternatives.map((alt) => alt.replace(/\$w/g, `(?!${LETTER_OR_DIGIT})`)).join('|');
  return new RegExp(`(?<!${LETTER_OR_DIGIT})(?:${body})`, 'iu');
}
