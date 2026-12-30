import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { commonChecks, compare, happened, newErrors } from '../../src/core/common.ts';
import type { FindingInput, StepResult } from '../../src/core/types.ts';
import { BAKERY, effectOf, normalOf, shotOf, stepOf, targetOf, type VisitParts, visitOf } from '../helpers/fakes.ts';

const NOTHING = effectOf();
/** A control that worked for the others. What it brings is missing for this visitor. */
const dead = (index: number, name: string, rest: Partial<StepResult> = {}): StepResult =>
  stepOf(index, name, { effect: NOTHING, missedText: [`${name} is open now`], ...rest });

/** What the common checks say when two normal visitors saw the first page and this visitor the second one. */
const check = (normal: VisitParts, visitor: VisitParts): FindingInput[] =>
  commonChecks(visitOf(visitor), normalOf(normal));
const rulesOf = (findings: FindingInput[]): string[] => findings.map((finding) => finding.rule);

describe('happened', () => {
  it('says what a control does for a normal visitor', () => {
    const does = (rest: Parameters<typeof effectOf>[0]): string =>
      happened(stepOf(0, 'Menu', { effect: effectOf(rest) }));
    assert.equal(does({ kinds: ['text'], added: ['Bread of the day.'] }), '"Bread of the day" appears.');
    assert.equal(does({ kinds: ['text'], removed: ['Bread of the day'] }), '"Bread of the day" goes away.');
    assert.equal(does({ kinds: ['state', 'dialog'] }), 'A dialog opens.');
    assert.equal(does({ kinds: ['state'] }), 'The control opens or changes its state.');
    assert.equal(does({ kinds: ['url'] }), 'It leads to another page.');
    assert.equal(does({ kinds: ['popup'] }), 'A new window opens.');
    assert.equal(does({ kinds: ['download'] }), 'A download starts.');
    assert.equal(does({ kinds: ['scroll'] }), 'The page moves to another part.');
    assert.equal(does({ kinds: ['style'] }), 'The page changes.');
  });
});

describe('newErrors', () => {
  it('leaves out what a normal visitor gets as well, and repeats nothing', () => {
    const normal = normalOf({ errors: ['old widget failed'] }, { errors: ['ad slot is empty'] });
    const visit = visitOf({
      errors: ['old widget failed', 'fbq is not defined', 'fbq is not defined', 'ad slot is empty'],
    });
    assert.deepEqual(newErrors(visit, normal), ['fbq is not defined']);
  });
});

describe('compare', () => {
  const step = (file: string): StepResult => stepOf(2, 'Menu', { shot: shotOf(file) });

  it('puts both pictures of the same moment next to each other', () => {
    const normal = normalOf({ shot: shotOf('you'), steps: [step('you-menu')] });
    const visit = visitOf({ shot: shotOf('they') });
    assert.deepEqual(compare('On arrival', normal, visit), [
      { kind: 'compare', caption: 'On arrival', you: shotOf('you'), them: shotOf('they') },
    ]);
    const [after] = compare('After the click', normal, visit, step('they-menu'));
    assert.ok(after?.kind === 'compare');
    assert.deepEqual([after.you.file, after.them.file], ['shots/you-menu.jpg', 'shots/they-menu.jpg']);
  });

  it('shows nothing when one of the pictures is missing', () => {
    assert.deepEqual(compare('On arrival', normalOf({ shot: shotOf('you') }), visitOf()), []);
    assert.deepEqual(compare('On arrival', normalOf(), visitOf({ shot: shotOf('they') })), []);
    assert.deepEqual(compare('After the click', normalOf(), visitOf(), step('they-menu')), []);
  });
});

describe('commonChecks', () => {
  it('has nothing to say when everything is the same', () => {
    const page: VisitParts = { steps: [stepOf(0, 'Menu')], errors: ['old widget failed'] };
    assert.deepEqual(check(page, page), []);
  });

  describe('when the page is empty', () => {
    it('says only that, because everything else follows from it', () => {
      const findings = check(
        { steps: [stepOf(0, 'Menu')], shot: shotOf('you') },
        { text: [], steps: [dead(0, 'Menu')], shot: shotOf('they'), errors: ['React is not defined'] },
      );
      assert.deepEqual(rulesOf(findings), ['blank-page']);
      const [blank] = findings;
      assert.equal(blank?.title, 'They opened the page and it was empty.');
      assert.equal(blank?.certain, true);
      assert.deepEqual(blank?.facts?.slice(1), [
        { label: 'Words they can read', value: '0' },
        { label: 'Error', value: 'React is not defined' },
      ]);
      assert.equal(blank?.exhibits?.length, 1);
    });

    it('wants a second look when there was no error', () => {
      assert.equal(check({}, { text: ['Loading'] })[0]?.certain, false);
    });

    it('does not call it empty when there is something to read', () => {
      const story = Array.from({ length: 60 }, (_, i) => `Chapter ${i} tells what happened on day ${i}`);
      const [little] = check({ text: story }, { text: story.slice(0, 2) });
      assert.equal(little?.rule, 'blank-page');
      assert.equal(little?.title, 'They opened the page and got 16 of 480 words.');
    });

    it('is quiet about everything when the visitor is not asked about empty pages', () => {
      const findings = check(
        { steps: [stepOf(0, 'Menu')] },
        { text: [], steps: [dead(0, 'Menu')], skip: new Set(['blank-page']) },
      );
      assert.deepEqual(findings, []);
    });

    it('notices it on a small page as well', () => {
      const small = ['# Sign in', 'Email', 'Password', 'Continue'];
      assert.deepEqual(rulesOf(check({ text: small }, { text: [] })), ['blank-page']);
      assert.deepEqual(rulesOf(check({ text: small }, { text: ['Sign in', 'Email'] })), []);
      assert.deepEqual(rulesOf(check({ text: small }, { text: [], arrival: { media: 1 } })), []);
    });
  });

  describe('when the page goes blank after a click', () => {
    const works = stepOf(0, 'Order', { words: 60 });

    it('names the control and what should have happened', () => {
      const [blank, ...others] = check(
        { steps: [works] },
        {
          steps: [
            stepOf(0, 'Order', {
              words: 0,
              effect: effectOf({ kinds: ['text'] }),
              errors: ['t.map is not a function'],
            }),
          ],
        },
      );
      assert.deepEqual(others, []);
      assert.equal(blank?.title, 'They pressed "Order" and the whole page went blank.');
      assert.equal(blank?.normally, '"Order is open now" appears.');
      assert.equal(blank?.certain, true);
      assert.deepEqual(blank?.targets, [targetOf('Order')]);
    });

    it('is not certain because of an error that everybody gets', () => {
      const [blank] = check(
        { steps: [works], errors: ['old widget failed'] },
        { steps: [stepOf(0, 'Order', { words: 0, errors: ['old widget failed'] })], errors: ['old widget failed'] },
      );
      assert.equal(blank?.rule, 'blank-page');
      assert.equal(blank?.certain, false);
    });

    it('notices it on a small page when nothing at all is left', () => {
      const text = ['# Bakery', 'In your basket', 'Add to basket'];
      const adds = stepOf(0, 'Add to basket', { words: 6 });
      const after = (left: Partial<StepResult>): string[] =>
        rulesOf(check({ text, steps: [adds] }, { text, steps: [stepOf(0, 'Add to basket', left)] }));
      assert.deepEqual(after({ words: 0, isEmpty: true }), ['blank-page']);
      assert.deepEqual(after({ words: 0 }), [], 'a picture is left');
      assert.deepEqual(after({ words: 2 }), []);
    });

    it('blames nobody when the same click empties the page for everybody', () => {
      const leaves = stepOf(0, 'Log in', { words: 2 });
      assert.deepEqual(check({ steps: [leaves] }, { steps: [leaves] }), []);
    });

    it('still finds the blank page after a button that led to another screen', () => {
      const leaves = stepOf(0, 'Log in', { words: 2 });
      const [blank] = check(
        { steps: [leaves, stepOf(1, 'Order', { words: 60 })] },
        { steps: [leaves, stepOf(1, 'Order', { words: 0 })] },
      );
      assert.equal(blank?.title, 'They pressed "Order" and the whole page went blank.');
    });

    describe('and something else is there instead', () => {
      const shows = (text: string, rest: Partial<StepResult> = {}): StepResult =>
        stepOf(0, 'Join', { words: 4, effect: effectOf({ kinds: ['text'], added: [text] }), ...rest });
      const joining = (rest: Partial<StepResult> = {}): VisitParts => ({
        steps: [shows('Joining…', { words: 60, ...rest })],
      });

      it('says what that is', () => {
        const [blank] = check(joining(), { steps: [shows('Something went wrong.')] });
        assert.equal(blank?.rule, 'blank-page');
        assert.equal(
          blank?.title,
          'They pressed "Join" and the page went away. What came instead is "Something went wrong".',
        );
      });

      it('blames nobody who got further than the normal visitors', () => {
        const usual = joining({ isUnfinished: true });
        assert.deepEqual(check(usual, { steps: [shows('Getting the stage ready…')] }), []);
      });

      it('does not take an error message or an empty page for the next screen', () => {
        const usual = joining({ isUnfinished: true });
        for (const step of [
          shows('Something went wrong.'),
          shows('Joining…'),
          shows('', { words: 0, effect: effectOf({ kinds: ['text'] }) }),
        ])
          assert.deepEqual(rulesOf(check(usual, { steps: [step] })), ['blank-page'], step.effect.added[0]);
      });
    });

    it('does not mind a long list that closes again', () => {
      const page: VisitParts = {
        steps: [stepOf(0, 'All 80 reviews', { words: 1100 }), stepOf(1, 'The best reviews', { words: 90 })],
      };
      assert.deepEqual(check(page, page), []);
    });

    it('still finds the blank page when a long list closed before', () => {
      const [all, best] = [stepOf(0, 'All 80 reviews', { words: 1100 }), stepOf(1, 'The best reviews', { words: 90 })];
      const [blank] = check(
        { steps: [all, best, stepOf(2, 'Order', { words: 95 })] },
        { steps: [all, best, stepOf(2, 'Order', { words: 0 })] },
      );
      assert.equal(blank?.title, 'They pressed "Order" and the whole page went blank.');
    });
  });

  describe('when text is missing', () => {
    it('says how much, and names the first heading', () => {
      const [missing, ...others] = check({}, { text: [...BAKERY.slice(0, 2), BAKERY[4] ?? ''] });
      assert.deepEqual(others, []);
      assert.equal(missing?.rule, 'missing-content');
      assert.equal(missing?.severity, 'friction');
      assert.match(missing?.title ?? '', /^\d\d% of the text never showed up for them, including "Opening hours"\.$/);
      assert.deepEqual(missing?.facts, [
        { label: 'Missing', value: '"Opening hours"' },
        { label: 'Missing', value: '"Monday to Saturday from seven until two, or until the shelves are empty"' },
      ]);
    });

    it('is a blocker when more than half of the text is gone', () => {
      assert.equal(check({}, { text: ['Hearth and Crumb', 'We bake sourdough bread'] })[0]?.severity, 'blocker');
    });

    it('does not blame a visitor for text that also differs between two normal visitors', () => {
      const quoteOf = (i: number): string[] => [
        `Customer number ${i} wrote: ${['crisp', 'warm', 'dark'][i]} crust, ${['soft', 'airy', 'dense'][i]} inside.`,
        `${['Anna', 'Bilal', 'Chidi'][i]} comes back ${['daily', 'weekly', 'often'][i]}.`,
      ];
      const normal = normalOf({ text: [...BAKERY, ...quoteOf(0)] }, { text: [...BAKERY, ...quoteOf(1)] });
      assert.deepEqual(commonChecks(visitOf({ text: [...BAKERY, ...quoteOf(2)] }), normal), []);
    });

    // What both normal visitors saw can still be there by chance, so a page with random text gets the benefit of
    // the doubt: 31% here, where 64% are gone. The Assistant and the Calm One are just as careful.
    it('is careful with a loss on a page with random content', () => {
      const reviews = [
        [
          'Anna from Ghent says our rye tastes like grandmother made it',
          'Nobody else gets seeds so crunchy, thinks Bilal',
        ],
        ['Chidi drives forty minutes because croissants are worth every kilometre', 'Dana orders baguettes for guests'],
        [
          'Emeka finally found pumpernickel without sugar',
          'Freya loves how cinnamon smells, and her neighbours do too',
        ],
      ];
      const normal = normalOf(
        { text: [...BAKERY, ...(reviews[0] ?? [])] },
        { text: [...BAKERY, ...(reviews[1] ?? [])] },
      );
      const half = BAKERY.slice(0, 2);
      const alone = commonChecks(visitOf({ text: half }), normalOf({ text: [...BAKERY] }));
      assert.equal(alone[0]?.rule, 'missing-content', 'without the reviews it is noticed');
      const [missing] = commonChecks(visitOf({ text: [...half, ...(reviews[2] ?? [])] }), normal);
      assert.deepEqual([alone[0]?.severity, missing?.severity], ['blocker', 'friction']);
      assert.match(missing?.title ?? '', /^31% of the text/);
    });

    it('does not mind a missing sentence or another number', () => {
      const many = [...BAKERY, ...BAKERY.map((text) => `${text} Really.`), 'Three loaves left.'];
      assert.deepEqual(check({ text: many }, { text: many.slice(0, -1) }), []);
      const prices = BAKERY.map((text, i) => `${text} Only €${i},95`);
      assert.deepEqual(check({ text: prices }, { text: prices.map((text) => text.replace(',95', ',49')) }), []);
    });

    it('names controls that are not there', () => {
      const [missing] = check(
        { steps: [stepOf(0, 'Order'), stepOf(1, 'Menu')] },
        { steps: [stepOf(0, 'Order', { outcome: 'missing', effect: NOTHING }), stepOf(1, 'Menu')] },
      );
      assert.equal(missing?.title, 'They could not find "Order".');
      assert.deepEqual(missing?.facts, [{ label: 'Missing control', value: '"Order"' }]);
      assert.deepEqual(missing?.targets, [targetOf('Order')]);
    });

    it('names a missing control on a small page as well', () => {
      const findings = check(
        { text: ['# Sign in', 'Email', 'Password', 'Continue'], steps: [stepOf(0, 'Continue')] },
        { text: ['# Sign in', 'Email', 'Password'], steps: [stepOf(0, 'Continue', { outcome: 'missing' })] },
      );
      assert.deepEqual(rulesOf(findings), ['missing-content']);
      assert.equal(findings[0]?.title, 'They could not find "Continue".');
    });

    it('does not miss a control when the same thing is there in another way', () => {
      const steps = [
        stepOf(0, 'Ingredients', { effect: effectOf({ kinds: ['text'], added: ['Flour, water and salt'] }) }),
      ];
      const gone = [stepOf(0, 'Ingredients', { outcome: 'missing', effect: NOTHING })];
      assert.deepEqual(rulesOf(check({ steps }, { steps: gone })), ['missing-content']);
      assert.deepEqual(
        check({ steps }, { text: [...BAKERY, 'Flour, water', 'Flour, water and salt.'], steps: gone }),
        [],
      );
      assert.deepEqual(check({ steps }, { text: [...BAKERY, '# Ingredients'], steps: gone }), []);
    });

    it('does not miss a switch for dark colors or a control that never worked', () => {
      const dark = stepOf(0, 'Dark', { effect: effectOf({ kinds: ['style'] }) });
      assert.deepEqual(check({ steps: [dark] }, { steps: [{ ...dark, outcome: 'missing' }] }), []);
      assert.deepEqual(check({ steps: [dead(0, 'Logo')] }, { steps: [stepOf(0, 'Logo', { outcome: 'missing' })] }), []);
    });
  });

  describe('when a control does nothing', () => {
    it('says which one, what it does for others, and why', () => {
      const [found, ...others] = check(
        { steps: [stepOf(0, 'Order', { shot: shotOf('you-order') })] },
        {
          steps: [dead(0, 'Order', { errors: ['fbq is not defined'], shot: shotOf('they-order') })],
          errors: ['fbq is not defined'],
        },
      );
      assert.deepEqual(others, []);
      assert.deepEqual(
        { ...found, exhibits: found?.exhibits?.length },
        {
          rule: 'dead-control',
          severity: 'friction',
          title: 'They pressed "Order" and nothing happened.',
          normally: '"Order is open now" appears.',
          facts: [{ label: 'Error', value: 'fbq is not defined' }],
          targets: [targetOf('Order')],
          exhibits: 1,
          certain: true,
        },
      );
    });

    it('wants a second look when there was no new error', () => {
      assert.equal(check({ steps: [stepOf(0, 'Order')] }, { steps: [dead(0, 'Order')] })[0]?.certain, false);
      const [found] = check(
        { steps: [stepOf(0, 'Order')], errors: ['old widget failed'] },
        { steps: [dead(0, 'Order', { errors: ['old widget failed'] })], errors: ['old widget failed'] },
      );
      assert.equal(found?.certain, false);
    });

    it('is a blocker when that is true for most of the page', () => {
      const names = ['Order', 'Menu', 'Search', 'Language'];
      const works = names.map((name, i) => stepOf(i, name));
      const [half] = check({ steps: works }, { steps: works.map((s, i) => (i < 2 ? dead(i, names[i] ?? '') : s)) });
      assert.equal(half?.severity, 'blocker');
      assert.equal(half?.title, 'They pressed "Order" and "Menu", and nothing happened.');
      const [one] = check({ steps: works }, { steps: works.map((s, i) => (i < 1 ? dead(i, names[i] ?? '') : s)) });
      assert.equal(one?.severity, 'friction');
      const [only] = check({ steps: works.slice(0, 1) }, { steps: [dead(0, 'Order')] });
      assert.equal(only?.severity, 'friction');
    });

    it('does not mind when they could read the same without pressing anything', () => {
      const unfolded = stepOf(0, 'Ingredients', { effect: NOTHING });
      assert.deepEqual(check({ steps: [stepOf(0, 'Ingredients')] }, { steps: [unfolded] }), []);
      const stays = stepOf(0, 'Close', { effect: NOTHING, staleText: ['We use cookies'] });
      const closes = stepOf(0, 'Close', { effect: effectOf({ kinds: ['text'], removed: ['We use cookies'] }) });
      assert.deepEqual(rulesOf(check({ steps: [closes] }, { steps: [stays] })), ['dead-control']);
    });

    it('does not count a control that does nothing for anybody', () => {
      assert.deepEqual(check({ steps: [dead(0, 'Logo')] }, { steps: [dead(0, 'Logo')] }), []);
      assert.deepEqual(check({ steps: [] }, { steps: [dead(0, 'Logo')] }), []);
    });
  });

  it('says what lies on top of a control', () => {
    const [covered] = check(
      { steps: [stepOf(0, 'Order')] },
      {
        steps: [
          stepOf(0, 'Order', {
            outcome: 'covered',
            effect: NOTHING,
            coveredBy: 'div "We use cookies"',
            shot: shotOf('top'),
          }),
        ],
      },
    );
    assert.equal(covered?.rule, 'covered-control');
    assert.equal(covered?.title, 'They could not press "Order", because something lies on top.');
    assert.deepEqual(covered?.facts, [{ label: 'On top', value: 'div "We use cookies"' }]);
    assert.equal(covered?.exhibits?.length, 1);
  });

  it('says when a control was pushed off the screen', () => {
    const outside = (index: number, name: string): StepResult =>
      stepOf(index, name, { outcome: 'covered', effect: NOTHING, isOutside: true, shot: shotOf(name) });
    const usual = ['Order', 'Menu', 'Map'].map((name, i) => stepOf(i, name));
    const wide = check({ steps: usual }, { steps: [outside(0, 'Order')] });
    assert.deepEqual(rulesOf(wide), ['covered-control']);
    assert.equal(wide[0]?.title, 'They could not press "Order", because it is outside of the screen.');
    assert.deepEqual(wide[0]?.facts, []);
    const covered = stepOf(1, 'Menu', { outcome: 'covered', effect: NOTHING });
    assert.equal(
      check({ steps: usual }, { steps: [outside(0, 'Order'), covered, outside(2, 'Map')] })[0]?.title,
      'They could not press "Order" and "Map", because they are outside of the screen.',
    );
  });

  it('mentions new errors once, and only when nothing else explains them', () => {
    assert.deepEqual(rulesOf(check({}, { errors: ['fbq is not defined'] })), ['page-error']);
    assert.equal(check({}, { errors: ['a', 'b'] })[0]?.title, '2 script errors that a normal visitor does not get.');
    // Without the control, the second visit would not know what to press.
    const [pressed] = check(
      { steps: [stepOf(0, 'Hours')] },
      { steps: [stepOf(0, 'Hours', { errors: ['theme is not defined'] })], errors: ['theme is not defined'] },
    );
    assert.equal(pressed?.title, 'They pressed "Hours" and a script failed.');
    assert.deepEqual(pressed?.targets, [targetOf('Hours')]);
    const both = check(
      { steps: [stepOf(0, 'Order')] },
      { steps: [dead(0, 'Order', { errors: ['fbq is not defined'] })], errors: ['fbq is not defined'] },
    );
    assert.deepEqual(rulesOf(both), ['dead-control']);
  });

  it('leaves out what makes no sense for this visitor', () => {
    const everything = check(
      { steps: [stepOf(0, 'Order'), stepOf(1, 'Menu')] },
      {
        text: BAKERY.slice(0, 2),
        steps: [dead(0, 'Order'), stepOf(1, 'Menu', { outcome: 'covered' })],
        skip: new Set(['missing-content', 'covered-control']),
      },
    );
    assert.deepEqual(rulesOf(everything), ['dead-control']);
  });
});
