/** The panel's palette from Valkolakki's own themes (`src/valkolakkiTheme.ts`). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contrast } from '@domain/oklch';
import { themePalette } from '../src/valkolakkiTheme';
import { VALKOLAKKI_THEMES } from './fixtures/themes';

const themes = Object.entries(VALKOLAKKI_THEMES);

test('every Valkolakki theme gives a readable panel (WCAG AA)', () => {
  assert.equal(themes.length, 7);
  for (const [name, theme] of themes) {
    const p = themePalette(theme)!;
    for (const surface of ['raised', 'tint'] as const)
      for (const text of ['ink', 'ink-2', 'muted'] as const) {
        const ratio = contrast(p[text], p[surface]);
        assert.ok(ratio >= 4.5, `${name}: ${text} on ${surface} ${ratio.toFixed(2)}`);
      }
    assert.ok(contrast(p['on-accent'], p.accent) >= 4.5, `${name}: button text`);
    assert.ok(contrast(p['on-accent'], p['accent-hover']) >= 4.5, `${name}: hovered button text`);
    assert.ok(contrast(p.accent, p.raised) >= 3, `${name}: the button stands out`);
    assert.ok(contrast(p.faint, p.raised) >= 3, `${name}: outline of a missing point`);
    assert.notEqual(p.tint, p.raised, `${name}: the score's box shows`);
  }
});

test('the panel takes the page, the text and the bright colour of the theme', () => {
  const am3 = themePalette(VALKOLAKKI_THEMES['Erikoisteema / 3am'])!;
  assert.deepEqual([am3.raised, am3.ink, am3.accent, am3['on-accent']], ['#000000', '#d4d4d4', '#6c9fd4', '#000000']);
  const violet = themePalette(VALKOLAKKI_THEMES['Terveyden Tumma / Violetti'])!;
  assert.deepEqual([violet.raised, violet.accent], ['#1e1e2e', '#cba6f7']);
  const blue = themePalette(VALKOLAKKI_THEMES['YTL Valkoinen / Sininen'])!;
  assert.deepEqual([blue.raised, blue.accent, blue['on-accent']], ['#ffffff', '#204d99', '#ffffff']);
});

test('without a usable theme there is no palette, so the colours from YO Grader are used', () => {
  const theme = VALKOLAKKI_THEMES['Erikoisteema / 3am'];
  assert.equal(themePalette({}), null);
  assert.equal(themePalette({ ...theme, surface: undefined }), null);
  assert.equal(themePalette({ ...theme, link: undefined, primary: undefined }), null);
  assert.equal(themePalette({ ...theme, text: '#222222' }), null, 'text that cannot be read');
  // Only the main colours left: the rest is mixed from them.
  const { surface, text, link } = theme;
  const p = themePalette({ surface, text, link })!;
  for (const value of Object.values(p)) assert.match(value, /^#[0-9a-f]{6}([0-9a-f]{2})?$/);
});
