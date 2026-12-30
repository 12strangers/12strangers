import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { agree, expectedLines, joinedBy, landedAt, problemWith, refusalOf } from '../../src/core/normal.ts';
import type { StepResult } from '../../src/core/types.ts';
import { BAKERY, effectOf, normalOf, requestOf, shotOf, snapshotOf, stepOf, visitOf } from '../helpers/fakes.ts';

describe('agree', () => {
  it('keeps a control that did the same for both visitors', () => {
    const { steps } = normalOf({ steps: [stepOf(0, 'Menu')] }, { steps: [stepOf(0, 'Menu')] });
    assert.deepEqual(
      steps.map((step) => [step.step.target.name, step.effect.kinds, step.effect.added]),
      [['Menu', ['text'], ['Menu is open now']]],
    );
  });

  it('drops a control that worked for only one of them', () => {
    const works = stepOf(0, 'Menu');
    for (const other of [
      stepOf(0, 'Menu', { effect: effectOf() }),
      stepOf(0, 'Menu', { outcome: 'covered' }),
      stepOf(0, 'Menu', { outcome: 'missing' }),
      stepOf(0, 'Menu', { outcome: 'failed' }),
    ]) {
      assert.deepEqual(normalOf({ steps: [works] }, { steps: [other] }).steps, []);
      assert.deepEqual(normalOf({ steps: [other] }, { steps: [works] }).steps, []);
    }
    assert.deepEqual(normalOf({ steps: [works] }, { steps: [] }).steps, []);
  });

  it('compares the same control, whatever the order was', () => {
    const { steps } = normalOf(
      { steps: [stepOf(0, 'Menu'), stepOf(3, 'Language')] },
      { steps: [stepOf(3, 'Language'), stepOf(0, 'Menu')] },
    );
    assert.deepEqual(
      steps.map((step) => step.step.target.name),
      ['Menu', 'Language'],
    );
  });

  it('does not believe in text that was different for each of them', () => {
    const says = (text: string) => stepOf(0, 'Joke', { effect: effectOf({ kinds: ['text'], added: [text] }) });
    assert.deepEqual(normalOf({ steps: [says('A baker walks in')] }, { steps: [says('Two loaves meet')] }).steps, []);
  });

  it('keeps only the part of the effect that both of them saw', () => {
    const [step] = normalOf(
      {
        steps: [
          stepOf(0, 'Order', {
            effect: effectOf({
              kinds: ['text', 'state', 'request'],
              added: ['Thank you', 'Order 4711'],
              removed: ['Your basket'],
              focusMoved: true,
              announced: true,
              afterMs: 40,
            }),
            shot: shotOf('order'),
          }),
        ],
      },
      {
        steps: [
          stepOf(0, 'Order', {
            effect: effectOf({
              kinds: ['text', 'state'],
              added: ['Order 4712', 'THANK YOU'],
              removed: ['Your  basket'],
              focusMoved: true,
              afterMs: 700,
            }),
          }),
        ],
      },
    ).steps;
    assert.deepEqual(step?.effect, {
      kinds: ['text', 'state'],
      added: ['Thank you'],
      removed: ['Your basket'],
      focusMoved: true,
      announced: false,
      afterMs: 700,
    });
    assert.equal(step?.shot?.file, 'shots/order.jpg');
  });

  it('remembers when one of them was looked at too early', () => {
    const [done, busy] = [stepOf(0, 'Join'), stepOf(0, 'Join', { isUnfinished: true })];
    const unfinished = (a: StepResult, b: StepResult): boolean =>
      normalOf({ steps: [a] }, { steps: [b] }).steps[0]?.isUnfinished === true;
    assert.deepEqual([unfinished(done, done), unfinished(busy, done), unfinished(done, busy)], [false, true, true]);
  });

  it('collects the errors that either of them had, so nobody else is blamed for them', () => {
    const { errors } = normalOf({ errors: ['a is not defined'] }, { errors: ['b is not defined'] });
    assert.deepEqual([...errors], ['a is not defined', 'b is not defined']);
  });

  it('measures how much of the text both of them got', () => {
    assert.equal(normalOf({ text: BAKERY }, { text: BAKERY }).agreement, 1);
    const more = normalOf({ text: ['one two three four'] }, { text: ['one two three four', 'five six seven eight'] });
    assert.equal(more.agreement, 0.5);
    const less = normalOf({ text: ['one two three four', 'five six seven eight'] }, { text: ['one two three four'] });
    assert.equal(less.agreement, 0.5);
  });

  it('expects from others only what both of them could read', () => {
    const normal = agree(
      visitOf({ text: [...BAKERY, 'Quote of the day: crumbs are forever.'] }),
      visitOf({ text: [...BAKERY, 'Quote of the day: knead less, wait more.'] }),
    );
    assert.deepEqual(
      expectedLines(normal).map((line) => line.text),
      BAKERY.map((text) => text.replace('# ', '')),
    );
  });
});

describe('joinedBy', () => {
  // Two people can be shown the same suggestion by chance.
  const lucky = [...BAKERY, 'People like you also bought the plum cake.'];

  it('expects only what all four could read', () => {
    const two = normalOf({ text: lucky });
    const texts = (normal: typeof two): string[] => expectedLines(normal).map((line) => line.text);
    assert.equal(texts(two).length, 6);
    const four = joinedBy(two, [snapshotOf(lucky), snapshotOf([...BAKERY, 'People like you also bought rye.'])]);
    assert.deepEqual(
      texts(four),
      BAKERY.map((text) => text.replace('# ', '')),
    );
    assert.ok(two.agreement === 1 && four.agreement < 1, `${four.agreement}`);
  });

  it('changes nothing when nobody else could have a look', () => {
    const two = normalOf({ text: lucky });
    assert.deepEqual(joinedBy(two, []), two);
  });
});

describe('landedAt', () => {
  const at = (asked: string, final: string): string | undefined => landedAt(new URL(asked), final);

  it('says where somebody ended up instead', () => {
    assert.equal(at('https://bakery.example/', 'https://bakery.example/de/'), 'https://bakery.example/de/');
    assert.equal(at('https://bakery.example/a', 'https://shop.bakery.example/a'), 'https://shop.bakery.example/a');
    assert.equal(at('https://a.example/', 'https://a.example/in?code=s3cr3t'), 'https://a.example/in?code=…');
  });

  it('does not take another spelling for another page', () => {
    for (const final of [
      ...['https://bakery.example/menu', 'http://bakery.example/menu/', 'https://www.bakery.example/menu'],
      ...[
        'https://bakery.example/menu/index.html',
        'https://bakery.example/menu?a=1',
        'https://bakery.example/menu#top',
      ],
      ...['about:blank', 'chrome-error://chromewebdata/', ''],
    ])
      assert.equal(at('https://bakery.example/menu', final), undefined, final);
  });
});

const words = (count: number): string[] => [Array.from({ length: count }, (_, i) => `word${i}`).join(' ')];

describe('problemWith', () => {
  it('is happy with an ordinary page', () => {
    assert.equal(problemWith(visitOf()), undefined);
    assert.equal(problemWith(visitOf({ status: 304 })), undefined);
  });

  it('recognizes a bot check by its title or by a short text', () => {
    for (const title of [
      'Just a moment...',
      'Attention Required! | Cloudflare',
      'Access Denied',
      'DDoS-Guard',
      'Un instant…',
      'Are you a robot?',
    ])
      assert.match(
        problemWith(visitOf({ arrival: { title }, text: ['Please wait'] })) ?? 'no problem',
        /bot check/,
        title,
      );
    assert.match(
      problemWith(visitOf({ text: ['Verify you are human by completing the action below.'] })) ?? 'no problem',
      /bot check/,
    );
  });

  it('recognizes the block page of Cloudflare, which has more than a hundred words', () => {
    const visit = visitOf({ status: 403, text: words(120), arrival: { title: 'Attention Required! | Cloudflare' } });
    assert.match(problemWith(visit) ?? 'no problem', /bot check/);
  });

  it('does not take a long article for a bot check', () => {
    for (const title of ['Un instant de bonheur', 'Airport security check rules for families', 'Just a moment of rest'])
      assert.equal(problemWith(visitOf({ text: words(600), arrival: { title } })), undefined, title);
    const article = visitOf({ text: [...words(600), 'The door says access denied in big red letters.'] });
    assert.equal(problemWith(article), undefined);
  });

  it('passes on what the server said, and what to do about it', () => {
    assert.match(problemWith(visitOf({ status: 404 })) ?? '', /no page at this address \(HTTP 404\)/);
    assert.match(problemWith(visitOf({ status: 401 })) ?? '', /HTTP 401.*--storage-state/);
    assert.match(problemWith(visitOf({ status: 429 })) ?? '', /^The site .*HTTP 429.*--parallel 1/);
    assert.equal(problemWith(visitOf({ status: 503, text: [] })), 'The page answered with HTTP 503.');
  });

  it('notices when everybody was sent to the login instead', () => {
    const sentTo = (url: string, asked = 'https://bakery.example/orders'): string | undefined =>
      problemWith(visitOf({ url: asked, arrival: { url } }));
    assert.equal(
      sentTo('https://bakery.example/login?next=/orders'),
      'The page sends everybody to its login, https://bakery.example/login?next=…. Use --storage-state or --header to let them in, or test the login itself.',
    );
    for (const login of [
      ...[
        'https://bakery.example/users/sign_in',
        'https://bakery.example/en/signin/',
        'https://bakery.example/sso/start',
      ],
      ...['https://auth.bakery.example/u/start', 'https://login.example/oauth2/authorize?a=b'],
    ])
      assert.match(sentTo(login) ?? '', /^The page sends everybody to its login/, login);
    for (const other of [
      ...['https://bakery.example/orders', 'https://bakery.example/de/orders', 'https://bakery.example/authors'],
      ...['https://bakery.example/blog/2026', 'https://bakery.example/assignments'],
    ])
      assert.equal(sentTo(other), undefined, other);
    // Some apps keep the page behind the hash. Any other hash is only a place on the page.
    assert.match(
      sentTo('https://bakery.example/#/login?next=1', 'https://bakery.example/#/orders') ?? '',
      /^The page sends everybody to its login/,
    );
    assert.match(sentTo('https://bakery.example/#!/sign-in', 'https://bakery.example/') ?? '', /to its login/);
    assert.equal(sentTo('https://bakery.example/#/login', 'https://bakery.example/#/login'), undefined);
    assert.equal(sentTo('https://bakery.example/orders#login', 'https://bakery.example/orders'), undefined);
    // Somebody who asks for the login gets the login.
    assert.equal(sentTo('https://bakery.example/de/login', 'https://bakery.example/login'), undefined);
  });

  it('notices an empty page, but not one that is all pictures', () => {
    assert.match(problemWith(visitOf({ text: [] })) ?? '', /was empty/);
    assert.match(problemWith(visitOf({ text: ['Loading'] })) ?? '', /was empty/);
    assert.equal(problemWith(visitOf({ text: [], arrival: { media: 1 } })), undefined);
  });
});

describe('refusalOf', () => {
  const refused = (url: string, type = 'fetch') => requestOf(url, { status: 429, type });

  it('knows nothing against an ordinary visit', () => {
    assert.equal(refusalOf(visitOf({ requests: [requestOf('https://bakery.example/app.js')] }), normalOf()), undefined);
  });

  it('notices when the site had enough of us', () => {
    for (const status of [429, 403, 503]) assert.equal(refusalOf(visitOf({ status }), normalOf())?.whole, true);
    const check = visitOf({ status: 200, text: ['One more step'], arrival: { title: 'Just a moment...' } });
    assert.match(refusalOf(check, normalOf())?.reason ?? '', /bot check/);
  });

  it('does not excuse a page that is broken', () => {
    assert.equal(refusalOf(visitOf({ status: 500 }), normalOf()), undefined);
    assert.equal(refusalOf(visitOf({ status: 404 }), normalOf()), undefined);
  });

  it('notices when only a part of the page was refused', () => {
    const visit = visitOf({ requests: [refused('https://bakery.example/api/loaves')] });
    assert.deepEqual([refusalOf(visit, normalOf())?.whole], [false]);
  });

  it('does not count what is refused for everybody, trackers or pictures', () => {
    const usual = { requests: [refused('https://bakery.example/api/weather')] };
    assert.equal(refusalOf(visitOf(usual), normalOf(usual)), undefined);
    assert.equal(refusalOf(visitOf(usual), normalOf({}, usual)), undefined);
    const others = [
      refused('https://www.google-analytics.com/g/collect'),
      refused('https://bakery.example/loaf.jpg', 'image'),
    ];
    assert.equal(refusalOf(visitOf({ requests: others }), normalOf()), undefined);
  });
});
