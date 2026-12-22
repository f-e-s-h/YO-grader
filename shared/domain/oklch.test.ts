import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contrast, luminance, oklchHex } from './oklch';

test('known colours convert: white, black, mid grey and red', () => {
  assert.equal(oklchHex(1, 0, 0), '#ffffff');
  assert.equal(oklchHex(0, 0, 0), '#000000');
  assert.equal(oklchHex(0.5999, 0, 0), '#808080');
  assert.equal(oklchHex(0.62796, 0.25768, 29.234), '#ff0000');
});

test('a colour the screen cannot show keeps its hue and lightness, with less colour', () => {
  const hex = oklchHex(0.9, 0.4, 250);
  assert.match(hex, /^#[0-9a-f]{6}$/);
  assert.ok(Math.abs(luminance(hex) - luminance(oklchHex(0.9, 0, 250))) < 0.05);
});

test('contrast is the WCAG ratio, in either order', () => {
  assert.equal(contrast('#000000', '#ffffff'), 21);
  assert.equal(contrast('#ffffff', '#000000'), 21);
  assert.equal(Math.round(contrast('#ffffff', '#b8500f') * 100) / 100, 5.01);
});
