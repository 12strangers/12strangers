import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createContext, runInContext } from 'node:vm';
import { commonLines, isShown, lossOf, norm, overlap, wordsOf } from '../../src/core/words.ts';
import { installKit, type Kit } from '../../src/page/kit.ts';
import { BAKERY, linesOf, snapshotOf } from '../helpers/fakes.ts';

/** The kit that runs in the page, started in an empty pretend window. */
function kitWithoutBrowser(): Kit {
  const idle = (): void => undefined;
  class Observer {
    observe = idle;
    disconnect = idle;
  }
  const window: Record<string, unknown> = {
    MutationObserver: Observer,
    PerformanceObserver: Observer,
    WebSocket: { prototype: { send: idle } },
    HTMLFormElement: { prototype: { submit: idle, requestSubmit: idle } },
    Navigator: { prototype: { sendBeacon: idle } },
    Element: { prototype: { attachShadow: idle } },
    document: { addEventListener: idle, documentElement: {}, querySelectorAll: () => [] },
    addEventListener: idle,
    requestAnimationFrame: idle,
    setTimeout: idle,
    performance,
    Intl,
  };
  window['window'] = window;
  runInContext(`(${installKit.toString()})()`, createContext(window));
  return window['__12strangers'] as Kit;
}

describe('norm', () => {
  it('ignores accents, case and the kind of white space', () => {
    assert.equal(norm('  Über\n\tuns '), 'uber uns');
    assert.equal(norm('Caf\u00e9'), norm('CAFE\u0301'));
    assert.equal(norm('10\u00a0000\u202fkm'), '10 000 km');
    assert.equal(norm('İstanbul'), 'istanbul');
  });

  it('makes pseudo-translated text comparable with the original', () => {
    assert.equal(norm('Öþéñ'.replace('þ', 'p')), 'open');
    assert.equal(norm('Ádd tó básket·····'), 'add to basket');
  });

  it('keeps letters that are not Latin', () => {
    assert.equal(norm('Свежий хлеб'), 'свежии хлеб');
    assert.notEqual(norm('パン'), '');
    assert.notEqual(norm('빵'), '');
  });

  it('is the same in the page and in the engine, or nothing could be compared', () => {
    const { norm: inThePage } = kitWithoutBrowser();
    for (const text of [
      '  Über\n uns ',
      'Ádd tó básket···',
      'İstanbul',
      'パン屋 ',
      'ЁЖ',
      '10\u00a0000',
      '\u200bhidden',
      '',
    ])
      assert.equal(inThePage(text), norm(text), JSON.stringify(text));
  });
});

describe('wordsOf', () => {
  it('counts words, not punctuation or symbols', () => {
    assert.deepEqual(wordsOf('Fresh bread — every day! ★★★ →'), ['fresh', 'bread', 'every', 'day']);
    assert.deepEqual(wordsOf('★★★★★ → …'), []);
    assert.deepEqual(wordsOf(''), []);
  });

  it('keeps a price together', () => {
    assert.deepEqual(wordsOf('Only €1,299.00'), ['only', '1,299.00']);
  });

  it('finds words in languages without spaces', () => {
    assert.ok(wordsOf('今日のパンはとても美味しいです。').length >= 4);
    assert.ok(wordsOf('ขนมปังสดใหม่ทุกเช้า').length >= 3);
  });
});

describe('commonLines', () => {
  it('keeps the lines of the first page that the second one has as well', () => {
    const first = snapshotOf(['# Fresh bread', 'Your visit number is 4711.', 'Open from seven.']);
    const second = snapshotOf(['OPEN FROM SEVEN.', '# Fresh  bread', 'Your visit number is 4712.']);
    assert.deepEqual(
      commonLines(first, second).map((line) => line.text),
      ['Fresh bread', 'Open from seven.'],
    );
  });
});

describe('overlap', () => {
  it('is the share of the words that are also on the other page', () => {
    assert.equal(overlap(linesOf(['one two three four']), linesOf(['four three', 'nine'])), 0.5);
    assert.equal(overlap(linesOf(BAKERY), linesOf([...BAKERY].reverse())), 1);
    assert.equal(overlap(linesOf(BAKERY), []), 0);
  });

  it('counts a repeated word only as often as it is there', () => {
    assert.equal(overlap(linesOf(['bread bread bread bread']), linesOf(['bread'])), 0.25);
  });

  it('has nothing to complain about when there was no text at all', () => {
    assert.equal(overlap([], linesOf(BAKERY)), 1);
    assert.equal(overlap(linesOf(['★★★']), []), 1);
  });
});

describe('lossOf', () => {
  const lost = (expected: string[], seen: string[], glimpsed: string[] = []): string[] =>
    lossOf(linesOf(expected), snapshotOf(seen, { glimpsed })).missing.map((line) => line.text);

  it('reports nothing when the page is the same', () => {
    assert.deepEqual(lossOf(linesOf(BAKERY), snapshotOf(BAKERY)), { kept: 1, missing: [] });
  });

  it('names headings first and then the longest text', () => {
    const { kept, missing } = lossOf(linesOf(BAKERY), snapshotOf([]));
    assert.equal(kept, 0);
    assert.deepEqual(
      missing.map((line) => line.text),
      [
        'Hearth and Crumb',
        'Opening hours',
        'Monday to Saturday from seven until two, or until the shelves are empty.',
        'We bake sourdough bread every morning before the city wakes up.',
        'Order before noon and collect your loaf the next day.',
      ],
    );
  });

  it('does not mind where a line breaks', () => {
    assert.deepEqual(
      lost(
        ['Order before noon and collect your loaf the next day.'],
        ['Order before noon', 'and collect your loaf', 'the next day.'],
      ),
      [],
    );
  });

  it('does not take a changed number for lost text', () => {
    assert.deepEqual(lost(['3 loaves left in the shop today'], ['2 loaves left in the shop today']), []);
    assert.deepEqual(lost(['Basket 0', '12 likes', '14:05', '€1,299'], ['Basket 1', '9 likes', '14:06', '€999']), []);
  });

  it('still notices when all the prices are gone', () => {
    assert.deepEqual(lost(['Sourdough', '€4.50', 'Rye', '€5.20'], ['Sourdough', 'Rye']), ['€4.50', '€5.20']);
  });

  it('does not let one number stand in for many', () => {
    assert.deepEqual(lost(['Step 1', 'Step 2', 'Step 3'], ['Step 1']), ['Step 2', 'Step 3']);
    assert.deepEqual(lost(['Step 1', 'Step 2', 'Step 3'], ['Step 3']), ['Step 1', 'Step 2']);
    assert.deepEqual(lost(['7 rolls', '8 rolls', '9 rolls'], ['5 rolls']), ['8 rolls', '9 rolls']);
  });

  it('counts text that was visible for a moment while scrolling', () => {
    assert.deepEqual(lost(['# Our bakers'], [], ['Our bakers']), []);
  });

  it('never misses decoration', () => {
    assert.deepEqual(lost(['★★★★★', '→', '|'], []), []);
    assert.equal(lossOf(linesOf(['★★★★★']), snapshotOf([])).kept, 1);
  });

  it('copes with a very long page', () => {
    const many = Array.from({ length: 5000 }, (_, i) => `Loaf number ${i} is made of flour, water and salt.`);
    assert.equal(lossOf(linesOf(many), snapshotOf(many)).kept, 1);
  });
});

describe('isShown', () => {
  const page = snapshotOf(['Choose your bread', 'Order before noon and collect it the next day.'], {
    glimpsed: ['Our bakers get up at three'],
  });

  it('finds a text in one place, in other words of the same sentence', () => {
    assert.equal(isShown('Order before noon and collect it tomorrow.', page), true);
    assert.equal(isShown('CHOOSE YOUR BREAD', page), true);
    assert.equal(isShown('Our bakers get up at three', page), true);
  });

  it('is not fooled by words that are spread over the page', () => {
    assert.equal(isShown('Choose noon and three', page), false);
  });

  it('does not find the name of a button in the middle of a sentence', () => {
    assert.equal(isShown('Order', page), false);
    assert.equal(isShown('Order', snapshotOf(['Order (3)'])), true);
    assert.equal(isShown('Opening hours', snapshotOf(['Our opening hours are on the door of the shop'])), false);
    assert.equal(isShown('Opening hours', snapshotOf(['Opening hours today'])), true);
  });

  it('says no to a text without words', () => {
    assert.equal(isShown('→', page), false);
    assert.equal(isShown('', page), false);
  });
});
