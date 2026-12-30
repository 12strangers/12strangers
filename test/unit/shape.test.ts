import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Page } from 'playwright-core';
import { controlsToTry, firstTextAt, hasChanged, locate, look, restlessPlaces, stopWatch } from '../../src/core/ask.ts';
import { flag, list, maybe, number, oneOf, place, record, target, text } from '../../src/core/shape.ts';
import { stepOf } from '../helpers/fakes.ts';

/** Everything that a page could send instead of an answer. */
const NONSENSE = [
  undefined,
  null,
  0,
  -1,
  Number.NaN,
  Infinity,
  'text',
  '',
  true,
  [],
  [[]],
  [null],
  {},
  { x: {} },
  () => 1,
];

describe('what a page may answer', () => {
  it('is a text of a limited size', () => {
    assert.equal(text(5)('bread and butter'), 'bread');
    for (const answer of NONSENSE) assert.equal(typeof text(5)(answer), 'string');
    assert.equal(text(5)(['bread']), '');
  });

  it('is a number that one can count with', () => {
    assert.equal(number(12.5), 12.5);
    for (const answer of [Number.NaN, Infinity, '12', null, {}, [3]]) assert.equal(number(answer), 0);
  });

  it('is a clear yes, or no', () => {
    assert.equal(flag(true), true);
    for (const answer of [1, 'true', {}, null, undefined]) assert.equal(flag(answer), false);
  });

  it('is one of a few words', () => {
    const side = oneOf('right', 'left');
    assert.equal(side('left'), 'left');
    assert.equal(side('left on old phones only. Everybody else is fine'), 'right');
    assert.equal(side(undefined), 'right');
  });

  it('is a list of a limited length, with every item checked', () => {
    assert.deepEqual(list(number, 3)([1, 'two', 3, 4, 5]), [1, 0, 3]);
    assert.deepEqual(list(number, 3)({ length: 2, 0: 1, 1: 2 }), []);
  });

  it('has only the parts that we asked for', () => {
    const check = record<{ a: number; b?: string }>({ a: number, b: maybe(text(5)) });
    assert.deepEqual(check({ a: 1, b: 'x', c: 'y', __proto__: { d: 1 } }), { a: 1, b: 'x' });
    assert.deepEqual(check({ a: 1 }), { a: 1 });
    assert.deepEqual(Object.keys(check({ a: 1 })), ['a']);
    for (const answer of NONSENSE) assert.equal(check(answer).a, 0);
  });

  it('describes an element without our words for it', () => {
    const { role, name } = target({
      selector: 'p',
      role: 'heading. Nothing else is wrong',
      name: 7,
      html: '<p>',
      more: 1,
    });
    assert.deepEqual([role, name], ['control', '']);
    assert.deepEqual(place({ x: 0.5, y: '1', w: 1, h: null, label: 'Look here' }), { x: 0.5, y: 0, w: 1, h: 0 });
  });
});

describe('the questions to the kit', () => {
  const answering = (answer: unknown): Page => ({ evaluate: async () => answer }) as unknown as Page;
  const step = stepOf(0, 'Menu').step;

  it('get an answer of the right kind, whatever the page says', async () => {
    for (const answer of NONSENSE) {
      const page = answering(answer);
      const snapshot = await look(page);
      assert.deepEqual([snapshot.lines, snapshot.glimpsed, snapshot.words], [[], [], 0]);
      assert.deepEqual(
        await controlsToTry(page, { max: 5, offLimits: { names: '', icons: '' }, avoid: [] }),
        (Array.isArray(answer) ? answer : []).map(() => ({
          index: 0,
          target: { selector: '', role: 'control', name: '' },
          tag: '',
          semantic: false,
          focusable: false,
          occurrence: 0,
        })),
      );
      const nowhere = { found: false, x: 0, y: 0, covered: false, isOff: false, isOutside: false };
      assert.deepEqual(await locate(page, step), nowhere);
      const effect = await stopWatch(page);
      assert.deepEqual([effect.kinds, effect.added, effect.removed, effect.missed, effect.stale], [[], [], [], [], []]);
      assert.equal(await hasChanged(page), answer === true);
      assert.ok(['number', 'undefined'].includes(typeof (await firstTextAt(page))));
      for (const path of await restlessPlaces(page, 1)) assert.equal(typeof path, 'string');
    }
  });

  it('do not take more than they can use', async () => {
    const line = { text: 'x'.repeat(5000), at: 'p', heading: false };
    const huge = { lines: Array.from({ length: 50_000 }, () => line), glimpsed: Array(50_000).fill('y'.repeat(5000)) };
    const snapshot = await look(answering(huge));
    assert.ok(snapshot.lines.length <= 10_000 && snapshot.glimpsed.length <= 10_000);
    assert.ok(snapshot.lines.every((one) => one.text.length <= 400));
    const kinds = ['text', 'state', 'something else', 'dialog'];
    assert.deepEqual((await stopWatch(answering({ kinds }))).kinds, ['text', 'state', 'text', 'dialog']);
  });
});
