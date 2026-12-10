/** parseRichText (S5): markdown blocks and inlines together with $…$ / $$…$$ math. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import samples from './__fixtures__/sample-revisions.json' with { type: 'json' };
import { parseRichText, type RichBlock, type RichInline } from './richText';

const text = (value: string): RichInline => ({ type: 'text', text: value });
const para = (...children: RichInline[]): RichBlock => ({ type: 'paragraph', children });
const item = (...blocks: RichBlock[]) => ({ blocks });

test('empty input and plain paragraphs', () => {
  assert.deepEqual(parseRichText(''), []);
  assert.deepEqual(parseRichText('   \n\n '), []);
  assert.deepEqual(parseRichText('Yksi rivi.\nToinen rivi.\n\nUusi kappale.'), [
    para(text('Yksi rivi.'), { type: 'break' }, text('Toinen rivi.')),
    para(text('Uusi kappale.')),
  ]);
  assert.deepEqual(parseRichText('a\r\n\r\nb'), [para(text('a')), para(text('b'))]);
});

test('bold and italics, nested and with math inside', () => {
  assert.deepEqual(parseRichText('**Vastaus:** $x = 2$ ja *huomaa* __tämä__ ja _tuo_'), [
    para(
      { type: 'bold', children: [text('Vastaus:')] },
      text(' '),
      { type: 'inline-math', tex: 'x = 2' },
      text(' ja '),
      { type: 'italic', children: [text('huomaa')] },
      text(' '),
      { type: 'bold', children: [text('tämä')] },
      text(' ja '),
      { type: 'italic', children: [text('tuo')] }
    ),
  ]);
  assert.deepEqual(parseRichText('*koko **lihavoitu** lause*'), [
    para({
      type: 'italic',
      children: [text('koko '), { type: 'bold', children: [text('lihavoitu')] }, text(' lause')],
    }),
  ]);
  assert.deepEqual(parseRichText('**teho $P = UI$**'), [
    para({ type: 'bold', children: [text('teho '), { type: 'inline-math', tex: 'P = UI' }] }),
  ]);
});

test('asterisks and underscores that are not markdown stay text', () => {
  assert.deepEqual(parseRichText('2 * 3 * 4 = 24'), [para(text('2 * 3 * 4 = 24'))]);
  assert.deepEqual(parseRichText('x_1 ja snake_case_name'), [para(text('x_1 ja snake_case_name'))]);
  assert.deepEqual(parseRichText('**kesken'), [para(text('**kesken'))]);
  assert.deepEqual(parseRichText('\\*ei kursiivia\\*'), [para(text('*ei kursiivia*'))]);
  // Markdown characters inside math are math.
  assert.deepEqual(parseRichText('$a*b*c$ ja $x_1 + x_2$'), [
    para({ type: 'inline-math', tex: 'a*b*c' }, text(' ja '), { type: 'inline-math', tex: 'x_1 + x_2' }),
  ]);
});

test('unordered and ordered lists, with start numbers and nesting', () => {
  assert.deepEqual(parseRichText('Puutteet:\n- yksikkö puuttuu\n* vastaus pyöristämättä\n\nLoppu.'), [
    para(text('Puutteet:')),
    {
      type: 'list',
      ordered: false,
      start: 1,
      items: [item(para(text('yksikkö puuttuu'))), item(para(text('vastaus pyöristämättä')))],
    },
    para(text('Loppu.')),
  ]);
  assert.deepEqual(parseRichText('3. kolmas\n4) neljäs\n   - ala-kohta\n\n5. viides'), [
    {
      type: 'list',
      ordered: true,
      start: 3,
      items: [
        item(para(text('kolmas'))),
        item(para(text('neljäs')), {
          type: 'list',
          ordered: false,
          start: 1,
          items: [item(para(text('ala-kohta')))],
        }),
        item(para(text('viides'))),
      ],
    },
  ]);
  // Switching between ordered and unordered starts a new list.
  const switched = parseRichText('1. a\n- b');
  assert.deepEqual(
    switched.map((b) => b.type === 'list' && b.ordered),
    [true, false]
  );
  // "**Bold**" at the start of a line is not a list item.
  assert.deepEqual(parseRichText('**Huom:** tarkista'), [
    para({ type: 'bold', children: [text('Huom:')] }, text(' tarkista')),
  ]);
});

test('display math is its own block, also inside a list item', () => {
  assert.deepEqual(parseRichText('Ratkaisu:\n$$x = \\frac{1}{2}$$\nsiis valmis'), [
    para(text('Ratkaisu:')),
    { type: 'display-math', tex: 'x = \\frac{1}{2}' },
    para(text('siis valmis')),
  ]);
  assert.deepEqual(parseRichText('Kaava \\[E = mc^2\\] pätee.'), [
    para(text('Kaava')),
    { type: 'display-math', tex: 'E = mc^2' },
    para(text('pätee.')),
  ]);
  assert.deepEqual(parseRichText('1. **Todistus:**\n$$a = b$$'), [
    {
      type: 'list',
      ordered: true,
      start: 1,
      items: [item(para({ type: 'bold', children: [text('Todistus:')] }), { type: 'display-math', tex: 'a = b' })],
    },
  ]);
});

test('headings become bold paragraphs', () => {
  assert.deepEqual(parseRichText('### Arvio\nHyvä.'), [
    para({ type: 'bold', children: [text('Arvio')] }),
    para(text('Hyvä.')),
  ]);
});

test('the sample grade’s correctApproach: a numbered list with bold labels and math', () => {
  const blocks = parseRichText(samples[0].tasks[0].correctApproach);
  assert.equal(blocks.length, 1);
  const list = blocks[0];
  assert.ok(list.type === 'list' && list.ordered);
  assert.equal(list.items.length, 4);
  assert.deepEqual(
    list.items[0].blocks[0],
    para(
      { type: 'bold', children: [text('Alkuaskel ('), { type: 'inline-math', tex: 'n=0' }, text('):')] },
      text(' '),
      { type: 'inline-math', tex: '\\sum_{k=0}^0 p_{0,k} = p_{0,0} = 1 = 2^0' },
      text('.')
    )
  );
  const last = list.items[3].blocks;
  assert.deepEqual(last[0], para({ type: 'bold', children: [text('Todistus:')] }));
  assert.equal(last[1].type, 'display-math');
  assert.ok(last[1].type === 'display-math' && last[1].tex.startsWith('\\begin{aligned}'));
  // No raw asterisks are left anywhere in the tree.
  assert.ok(!JSON.stringify(blocks).includes('**'));
});
