import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contrast } from './oklch';
import { BACKGROUNDS, Colour, paletteFor, paletteVars, parseSharedLook, toHue } from './palettes';

const HUES = Array.from({ length: 72 }, (_, i) => i * 5);
const COLOURS: [string, Colour][] = [
  ['orange', { accent: 'orange', hue: 0 }],
  ['blue', { accent: 'blue', hue: 0 }],
  ...HUES.map((hue) => [`own ${hue}`, { accent: 'own', hue }] as [string, Colour]),
];

for (const background of BACKGROUNDS) {
  test(`${background}: text is readable in every colour, also any own hue (WCAG AA, 4.5:1)`, () => {
    for (const [name, colour] of COLOURS) {
      const p = paletteFor(colour, background);
      for (const surface of ['ground', 'raised', 'tint'] as const)
        for (const text of ['ink', 'ink-2', 'muted'] as const) {
          const ratio = contrast(p[text], p[surface]);
          assert.ok(ratio >= 4.5, `${name}: ${text} on ${surface} ${ratio.toFixed(2)}`);
        }
      assert.ok(contrast(p['on-accent'], p.accent) >= 4.5, `${name}: button text`);
      assert.ok(contrast(p['on-accent'], p['accent-hover']) >= 3.5, `${name}: hovered button text`);
    }
  });

  test(`${background}: a missing point block's outline shows (3:1)`, () => {
    for (const [name, colour] of COLOURS) {
      const p = paletteFor(colour, background);
      assert.ok(contrast(p.faint, p.ground) >= 3, `${name}: ${contrast(p.faint, p.ground).toFixed(2)}`);
    }
  });
}

test('the tint follows the colour; light and black stay neutral', () => {
  const orange = { accent: 'orange', hue: 0 } as const;
  const blue = { accent: 'blue', hue: 0 } as const;
  assert.notEqual(paletteFor(orange, 'tinted').ground, paletteFor(blue, 'tinted').ground);
  assert.equal(paletteFor(orange, 'black').ground, '#000000');
  assert.equal(paletteFor(blue, 'light').ground, '#ffffff');
});

test("an own hue at blue's or orange's hue comes out close to the hand-made tint", () => {
  const distance = (a: string, b: string) =>
    Math.max(...[1, 3, 5].map((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16))));
  for (const [accent, hue] of [
    ['orange', 57],
    ['blue', 252],
  ] as const) {
    const made = paletteFor({ accent, hue: 0 }, 'tinted');
    const own = paletteFor({ accent: 'own', hue }, 'tinted');
    for (const name of ['ground', 'raised', 'tint', 'line', 'ink'] as const)
      assert.ok(distance(made[name], own[name]) <= 5, `${accent} ${name}: ${made[name]} vs ${own[name]}`);
  }
});

test('a palette becomes the CSS variables the app and the panel read', () => {
  const vars = paletteVars(paletteFor({ accent: 'orange', hue: 0 }, 'light'));
  assert.equal(vars['--color-ink'], '#26262b');
  assert.equal(vars['--color-on-accent'], '#ffffff');
});

test('a hue is a whole number from 0 to 359', () => {
  assert.equal(toHue(185.4), 185);
  assert.equal(toHue(360), 0);
  assert.equal(toHue(-10), 350);
  assert.equal(toHue('185'), null);
  assert.equal(toHue(NaN), null);
});

test('the shared look is read back; anything malformed is ignored', () => {
  const look = { accent: 'own', hue: 200, dark: 'black', motion: 'subtle' };
  assert.deepEqual(parseSharedLook(JSON.stringify(look)), look);
  assert.deepEqual(parseSharedLook(JSON.stringify({ ...look, extra: '<b>' })), look);
  for (const bad of [
    null,
    '',
    'x',
    'null',
    JSON.stringify({ ...look, accent: 'pink' }),
    JSON.stringify({ ...look, hue: 'red' }),
    JSON.stringify({ ...look, dark: 'light' }),
    JSON.stringify({ ...look, motion: 'wild' }),
  ])
    assert.equal(parseSharedLook(bad), null, String(bad));
});
