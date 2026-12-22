import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DARK_BACKGROUNDS, Palette, paletteFor, paletteVars, STYLE_NAMES } from './palettes';

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const everyPalette: [string, Palette][] = STYLE_NAMES.flatMap((style) => [
  [`${style} light`, paletteFor(style, false)] as [string, Palette],
  ...DARK_BACKGROUNDS.map((bg) => [`${style} dark ${bg}`, paletteFor(style, true, bg)] as [string, Palette]),
]);

for (const [name, p] of everyPalette) {
  test(`${name}: text is readable on every surface (WCAG AA, 4.5:1)`, () => {
    for (const surface of ['ground', 'raised', 'tint'] as const)
      for (const text of ['ink', 'ink-2', 'muted'] as const) {
        const ratio = contrast(p[text], p[surface]);
        assert.ok(ratio >= 4.5, `${text} on ${surface}: ${ratio.toFixed(2)}`);
      }
    for (const accent of ['accent', 'accent-hover'] as const) {
      const ratio = contrast(p['on-accent'], p[accent]);
      assert.ok(ratio >= (accent === 'accent' ? 4.5 : 3.5), `on-accent on ${accent}: ${ratio.toFixed(2)}`);
    }
  });

  test(`${name}: earned and missing blocks can be told apart (3:1)`, () => {
    assert.ok(contrast(p.block, p['block-off']) >= 3);
    assert.ok(contrast(p.faint, p.ground) >= 3, `faint on ground: ${contrast(p.faint, p.ground).toFixed(2)}`);
  });
}

test('a palette becomes the CSS variables the app and the panel read', () => {
  const vars = paletteVars(paletteFor('graphite', false));
  assert.equal(vars['--color-ink'], '#26262b');
  assert.equal(vars['--color-on-accent'], '#ffffff');
});
