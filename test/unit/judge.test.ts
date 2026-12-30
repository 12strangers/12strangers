import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CannotTell,
  cleanTarget,
  confirm,
  type Judgement,
  judge,
  reasonFor,
  recognize,
  undecided,
  withdraw,
} from '../../src/core/judge.ts';
import type { FindingInput, Fingerprint, Rule } from '../../src/core/types.ts';
import { findingOf, printsOf, SOMEBODY, targetOf, visitOf } from '../helpers/fakes.ts';

const RULES = new Map<string, Rule>(
  [
    { id: 'big-thing', severity: 'blocker' as const, title: 'Big', means: 'It is big.', fix: 'Make it small.' },
    { id: 'odd-thing', severity: 'friction' as const, title: 'Odd', means: 'It is odd.', fix: 'Make it even.' },
    { id: 'tiny-thing', severity: 'note' as const, title: 'Tiny', means: 'It is tiny.', fix: 'Leave it.' },
  ].map((rule) => [rule.id, rule]),
);

const judged = (inputs: FindingInput[], url?: string, who = SOMEBODY): Judgement =>
  judge(visitOf({ who, ...(url ? { url } : {}) }), inputs, RULES);

describe('judge', () => {
  it('lets a visitor in when nothing went wrong, and says how it went', () => {
    assert.deepEqual(judged([]), { verdict: 'got-in', headline: 'Everything worked.', findings: [] });
    const visit = visitOf({ welcome: 'They said no and nothing followed them.' });
    assert.equal(judge(visit, [], RULES).headline, 'They said no and nothing followed them.');
  });

  it('does not praise a visit that proved nothing', () => {
    const visit = (doubt: string) => visitOf({ welcome: 'Every button still worked.', doubt });
    const doubt = 'there was no button on this page.';
    assert.deepEqual(judge(visit(doubt), [], RULES), {
      verdict: 'unsure',
      headline: "We couldn't tell: there was no button on this page.",
      findings: [],
    });
    // What went wrong went wrong, and a hint stays a hint.
    assert.equal(judge(visit(doubt), [{ rule: 'odd-thing', title: 'Odd.' }], RULES).verdict, 'struggled');
    const { verdict, findings } = judge(visit(doubt), [{ rule: 'tiny-thing', title: 'Tiny.' }], RULES);
    assert.deepEqual([verdict, findings.length], ['unsure', 1]);
  });

  it('decides by the worst finding, in whatever order they come', () => {
    const { verdict, headline, findings } = judged([
      { rule: 'tiny-thing', title: 'A tiny thing.' },
      { rule: 'odd-thing', title: 'An odd thing.' },
      { rule: 'big-thing', title: 'A big thing.' },
      { rule: 'odd-thing', title: 'Another odd thing.' },
    ]);
    assert.equal(verdict, 'turned-away');
    assert.equal(headline, 'A big thing.');
    assert.deepEqual(
      findings.map((finding) => finding.title),
      ['A big thing.', 'An odd thing.', 'Another odd thing.', 'A tiny thing.'],
    );
  });

  it('says that somebody struggled when there is friction and no blocker', () => {
    const { verdict, headline } = judged([
      { rule: 'tiny-thing', title: 'A tiny thing.' },
      { rule: 'odd-thing', title: 'An odd thing.' },
    ]);
    assert.deepEqual([verdict, headline], ['struggled', 'An odd thing.']);
  });

  it('never turns anybody away because of a note', () => {
    const { verdict, headline, findings } = judged([{ rule: 'tiny-thing', title: 'A tiny thing.' }]);
    assert.deepEqual([verdict, headline, findings.length], ['got-in', 'Everything worked.', 1]);
  });

  it('takes severity and fix from the rule, unless the check knows better', () => {
    const [usual, harsher] = judged([
      { rule: 'odd-thing', title: 'An odd thing.' },
      { rule: 'odd-thing', title: 'A very odd thing.', severity: 'blocker' },
    ]).findings.reverse();
    assert.deepEqual([usual?.severity, usual?.fix], ['friction', 'Make it even.']);
    assert.equal(harsher?.severity, 'blocker');
  });

  it('cleans everything that comes from the page', () => {
    const secret = ['ghp', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'].join('_');
    const [finding] = judged([
      {
        rule: 'odd-thing',
        title: `They pressed "${secret}".`,
        normally: `"${secret}" appears.`,
        facts: [{ label: 'Error', value: `${secret} is not defined` }],
        targets: [{ selector: '#a', role: 'button', name: secret, html: `<button title="${secret}">` }],
      },
    ]).findings;
    assert.ok(finding);
    assert.ok(!JSON.stringify(finding).includes(secret), JSON.stringify(finding));
    assert.equal(finding.facts[0]?.value, '[hidden] is not defined');
  });

  it('cleans what it shows as proof, and keeps the lines of a longer text', () => {
    const mail = 'anna.lee@mail.test';
    const shot = { file: 'shots/tabber-01-menu.jpg', width: 1280, height: 800, alt: `The page of ${mail}` };
    const [finding] = judged([
      {
        rule: 'odd-thing',
        title: 'Odd.',
        exhibits: [
          {
            kind: 'compare',
            caption: `After pressing "${mail}"`,
            you: shot,
            them: { ...shot, marks: [{ x: 0, y: 0, w: 1, h: 1, label: mail }] },
          },
          { kind: 'heard', caption: 'What they heard', lines: [{ role: 'button', text: mail, bad: true }] },
          { kind: 'text', caption: 'Everything it could read', text: `Signed in as ${mail}\nOrder a loaf` },
          { kind: 'path', caption: 'Where they went', shot, stops: [{ n: 1, x: 0.5, y: 0.5, name: mail }] },
        ],
      },
    ]).findings;
    assert.ok(finding);
    assert.ok(!JSON.stringify(finding).includes('anna'), JSON.stringify(finding.exhibits));
    const [compare, heard, text, path] = finding.exhibits;
    assert.ok(compare?.kind === 'compare' && heard?.kind === 'heard' && text?.kind === 'text' && path?.kind === 'path');
    assert.equal(compare.you.file, shot.file);
    assert.deepEqual(heard.lines, [{ role: 'button', text: '[hidden]', bad: true }]);
    assert.equal(text.text, 'Signed in as [hidden]\nOrder a loaf');
    assert.deepEqual(path.stops, [{ n: 1, x: 0.5, y: 0.5, name: '[hidden]' }]);
  });

  it('keeps a finding short when a page is excessive', () => {
    const [finding] = judged([
      {
        rule: 'odd-thing',
        title: 'word '.repeat(200),
        normally: 'word '.repeat(200),
        facts: Array.from({ length: 50 }, (_, i) => ({ label: `Fact ${i}`, value: 'word '.repeat(200) })),
        targets: Array.from({ length: 50 }, (_, i) =>
          targetOf(`Button ${i} ${'x'.repeat(500)}`, { selector: `#${'a > '.repeat(500)}b`, html: 'x'.repeat(5000) }),
        ),
      },
    ]).findings;
    assert.ok(finding);
    assert.ok(finding.title.length <= 240);
    assert.ok((finding.normally?.length ?? 0) <= 200);
    assert.equal(finding.facts.length, 12);
    assert.equal(finding.targets.length, 12);
    assert.ok(JSON.stringify(finding).length < 15_000);
  });

  it('leaves out what is not known instead of writing undefined', () => {
    const [finding] = judged([{ rule: 'odd-thing', title: 'Odd.', targets: [targetOf('Menu')] }]).findings;
    assert.ok(finding);
    assert.ok(!('normally' in finding));
    assert.ok(!('html' in (finding.targets[0] ?? {})));
    assert.deepEqual([finding.facts, finding.exhibits], [[], []]);
  });

  it('manages with a rule it has never heard of', () => {
    const [finding] = judged([{ rule: 'home-made', title: 'Something.' }]).findings;
    assert.deepEqual([finding?.severity, finding?.fix], ['friction', '']);
  });
});

describe('cleanTarget', () => {
  it('makes a control presentable, because the report lists what was tried as well', () => {
    assert.deepEqual(cleanTarget({ selector: '#me', role: 'button', name: 'Account of\n anna.lee@mail.test' }), {
      selector: '#me',
      role: 'button',
      name: 'Account of [hidden]',
    });
    const html = '<a title="anna.lee@mail.test">';
    assert.equal(cleanTarget({ selector: '#me', role: 'link', name: 'Me', html }).html, '<a title="[hidden]">');
  });
});

describe('the fingerprints of a finding', () => {
  const prints = (input: Partial<FindingInput>, url?: string, who = SOMEBODY): Fingerprint[] =>
    judged([{ rule: 'odd-thing', title: 'Odd.', ...input }], url, who).findings[0]?.fingerprints ?? [];
  const print = (...input: Parameters<typeof prints>): string => {
    const [only, ...more] = prints(...input);
    assert.ok(only && more.length === 0);
    return only.id;
  };
  const about = (...names: string[]) => ({ targets: names.map((name) => targetOf(name)) });

  it('tell two folders apart that are both served at "/"', () => {
    const idIn = (target: string): string | undefined =>
      judge(visitOf({ who: SOMEBODY }), [{ rule: 'odd-thing', title: 'Odd.', ...about('Menu') }], RULES, target)
        .findings[0]?.fingerprints[0]?.id;
    assert.notEqual(idIn('./shop'), idIn('./account'));
    assert.equal(idIn('./shop'), idIn('./shop'));
  });

  it('are one for each element, so a new one does not hide behind the old ones', () => {
    const both = prints(about('Order', 'Menu'));
    assert.deepEqual(both, [...prints(about('Order')), ...prints(about('Menu'))]);
    assert.deepEqual(
      both.map((one) => one.about),
      ['Order', 'Menu'],
    );
    // Twenty buttons in a list are one mistake in the code.
    assert.equal(prints(about('Remove 1', 'Remove 2', 'Remove 3')).length, 1);
    // All elements count, also when the report only lists the first ones.
    assert.equal(prints(about(...Array.from('abcdefghijklmnopqrst'))).length, 20);
  });

  it('is twelve hexadecimal digits', () => {
    assert.match(print({}), /^[\da-f]{12}$/);
  });

  it('stays the same when only the words around the problem change', () => {
    assert.equal(
      print({ ...about('Order'), title: '34% of the text is gone.' }),
      print({
        ...about('Order'),
        title: '36% of the text is gone.',
        severity: 'blocker',
        facts: [{ label: 'a', value: 'b' }],
      }),
    );
  });

  it('stays the same when a number on a button changes', () => {
    assert.equal(print(about('Basket (3)')), print(about('Basket (12)')));
    assert.equal(print(about('999 reviews')), print(about('1,000 reviews')));
    assert.equal(print(about('999 avis')), print(about('1\u202f000 avis')));
    assert.equal(print(about('Pay €9.99')), print(about('Pay €1.299,50')));
    assert.equal(print(about('Closes at 9:30')), print(about('Closes at 21')));
  });

  it('stays the same when the case changes', () => {
    assert.equal(print(about('Order')), print(about('ORDER')));
  });

  it('stays the same on another host or port, and with other values in the address', () => {
    const here = print(about('Order'), 'http://localhost:3000/shop?session=1#top');
    assert.equal(print(about('Order'), 'https://bakery.example/shop?session=2'), here);
  });

  it('differs for another page, visitor, rule or control', () => {
    const all = [
      print(about('Order'), 'https://bakery.example/'),
      print(about('Order'), 'https://bakery.example/shop'),
      print(about('Order'), undefined, { ...SOMEBODY, id: 'somebody-else' }),
      print({ ...about('Order'), rule: 'big-thing' }),
      print(about('Menu')),
      print({}),
    ];
    assert.equal(new Set(all).size, all.length);
  });

  it('uses the place on the page when a control has no name', () => {
    const at = (selector: string) => ({ targets: [targetOf('', { selector })] });
    assert.notEqual(print(at('header > button')), print(at('footer > button')));
    assert.equal(print(at('li:nth-of-type(3) > button')), print(at('li:nth-of-type(4) > button')));
  });
});

describe('recognize', () => {
  const finding = findingOf({ fingerprints: ['Order', 'Menu'].map((about) => ({ id: about.toLowerCase(), about })) });

  it('knows a finding when all of its elements were there before', () => {
    assert.equal(recognize(finding, new Map()), finding);
    const before = new Map([
      ['order', 'friction'],
      ['menu', 'friction'],
      ['search', 'friction'],
    ] as const);
    assert.deepEqual(recognize(finding, before), { ...finding, known: true });
    assert.equal(recognize(findingOf({ fingerprints: printsOf('other') }), before).known, undefined);
  });

  it('says which element is new', () => {
    const { known, facts } = recognize(finding, new Map([['order', 'friction']]));
    assert.deepEqual([known, facts], [undefined, [{ label: 'New', value: '"Menu"' }]]);
  });

  it('takes a finding that got worse for a new one', () => {
    const before = new Map([
      ['order', 'friction'],
      ['menu', 'friction'],
    ] as const);
    assert.equal(recognize({ ...finding, severity: 'blocker' }, before).known, undefined);
    // Better is not new.
    assert.equal(recognize({ ...finding, severity: 'note' }, before).known, true);
  });
});

describe('confirm', () => {
  const FINE = { welcome: 'Fine.' };
  const result = (findings: ReturnType<typeof findingOf>[]): Judgement => ({
    verdict: findings.length > 0 ? 'struggled' : 'got-in',
    headline: findings[0]?.title ?? 'Everything worked.',
    findings,
  });
  const order = findingOf({ rule: 'dead-control', targets: [targetOf('Order')] });
  const menu = findingOf({ rule: 'dead-control', targets: [targetOf('Menu')] });
  const slow = findingOf({ rule: 'slow-start', severity: 'blocker', title: 'They waited in front of a white page.' });
  const suspects = new Set(['dead-control', 'slow-start']);

  it('keeps what went wrong both times', () => {
    const { verdict, headline, findings } = confirm(result([order]), result([order]), suspects, FINE);
    assert.deepEqual([verdict, headline, findings], ['struggled', order.title, [order]]);
  });

  it('drops what went wrong only once and lets the visitor in after all', () => {
    assert.deepEqual(confirm(result([order]), result([]), suspects, FINE), {
      verdict: 'got-in',
      headline: 'Fine.',
      findings: [],
    });
  });

  it('does not take trouble with another control for a confirmation', () => {
    assert.equal(confirm(result([order]), result([menu]), suspects, FINE).verdict, 'got-in');
    assert.equal(confirm(result([order]), result([slow]), suspects, FINE).verdict, 'got-in');
  });

  it('is content with the same rule when no control is involved', () => {
    assert.deepEqual(confirm(result([slow]), result([{ ...slow, title: 'Again.' }]), suspects, FINE).findings, [slow]);
  });

  it('only claims as much as both visits had', () => {
    const milder = { ...slow, severity: 'friction' as const, title: 'They waited a little.' };
    for (const [first, second] of [
      [slow, milder],
      [milder, slow],
    ] as const) {
      const { verdict, headline } = confirm(result([first]), result([second]), suspects, FINE);
      assert.deepEqual([verdict, headline], ['struggled', milder.title]);
    }
  });

  it('keeps findings that did not need a second look', () => {
    const certain = findingOf({ rule: 'lang-missing', targets: [] });
    const { findings } = confirm(result([certain, order]), result([]), suspects, FINE);
    assert.deepEqual(findings, [certain]);
  });

  it('decides again when the worst finding is gone', () => {
    const first = { verdict: 'turned-away' as const, headline: slow.title, findings: [slow, order] };
    const { verdict, headline } = confirm(first, result([order]), suspects, FINE);
    assert.deepEqual([verdict, headline], ['struggled', order.title]);
  });

  it('does not praise what neither of the two visits has shown', () => {
    const doubt = 'there was no button on this page.';
    const again: Judgement = { ...undecided(doubt), findings: [] };
    const { verdict, headline } = confirm(result([order]), again, suspects, { welcome: 'Fine.', doubt });
    assert.deepEqual([verdict, headline], ['unsure', "We couldn't tell: there was no button on this page."]);
  });

  it('changes nothing when the second visit could not be finished', () => {
    const first = result([order]);
    assert.equal(confirm(first, undecided('the visit ran out of time.'), suspects, FINE), first);
  });

  it('only blames the controls that failed both times', () => {
    const both = findingOf({
      severity: 'blocker',
      title: 'They pressed "Order" and "Menu", and nothing happened.',
      targets: [targetOf('Order'), targetOf('Menu')],
    });
    const other = findingOf({ rule: 'lang-missing', title: 'The page does not say its language.' });
    const { verdict, headline, findings } = confirm(result([both, other]), result([order]), suspects, FINE);
    assert.deepEqual([verdict, headline], ['struggled', order.title]);
    assert.deepEqual(findings, [order, other]);
  });

  it('puts the worst finding first, also when another one became milder', () => {
    const many = findingOf({ severity: 'blocker', targets: [targetOf('Order'), targetOf('Menu')] });
    const { verdict, headline } = confirm(result([many, slow]), result([order, slow]), suspects, FINE);
    assert.deepEqual([verdict, headline], ['turned-away', slow.title]);
  });

  it('keeps the first story when the second time the page was empty from the start', () => {
    const pressed = findingOf({ rule: 'blank-page', severity: 'blocker', targets: [targetOf('Order')] });
    const empty = findingOf({ rule: 'blank-page', severity: 'blocker', title: 'It was empty.' });
    const { findings } = confirm(result([pressed]), result([empty]), new Set(['blank-page']), FINE);
    assert.deepEqual(findings, [pressed]);
  });
});

describe('withdraw', () => {
  const certain = findingOf({ rule: 'lang-missing', title: 'The page does not say its language.' });
  const doubtful = findingOf({ severity: 'blocker', title: 'It was empty.' });
  const judgement: Judgement = { verdict: 'turned-away', headline: doubtful.title, findings: [doubtful, certain] };

  it('takes back what could not be proven and keeps the rest', () => {
    assert.deepEqual(withdraw(judgement, [doubtful], 'the site refused this visit.'), {
      verdict: 'struggled',
      headline: certain.title,
      findings: [certain],
    });
  });

  it('knows nothing when nothing is left', () => {
    const { verdict, headline } = withdraw(judgement, [doubtful, certain], 'the site refused this visit.');
    assert.deepEqual([verdict, headline], ['unsure', "We couldn't tell: the site refused this visit."]);
  });
});

describe('undecided', () => {
  it('is neither good nor bad news', () => {
    assert.deepEqual(undecided('the page took too long to answer.'), {
      verdict: 'unsure',
      headline: "We couldn't tell: the page took too long to answer.",
      findings: [],
    });
  });
});

describe('reasonFor', () => {
  const reason = (message: string): string => reasonFor(new Error(message), undefined);

  it('explains in plain words why a page did not open', () => {
    assert.match(
      reason('page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:3000/\nCall log:'),
      /Is the server running/,
    );
    assert.match(reason('page.goto: net::ERR_NAME_NOT_RESOLVED at https://bakry.example/'), /Is it spelled right/);
    assert.match(reason('page.goto: net::ERR_CERT_DATE_INVALID at https://bakery.example/'), /ERR_CERT_DATE_INVALID/);
    assert.match(reason('page.goto: Timeout 30000ms exceeded.'), /too long/);
  });

  it('does not blame the browser when the server closed the connection', () => {
    assert.equal(reason('page.goto: net::ERR_CONNECTION_CLOSED at https://bakery.example/'), 'the server hung up.');
  });

  it('lets a stranger give the reason', () => {
    const error = new CannotTell('the banner speaks Klingon.');
    assert.equal(reasonFor(error, visitOf({ timeLeft: () => 0 })), 'the banner speaks Klingon.');
  });

  it('knows a crash from a time limit', () => {
    assert.equal(
      reason('page.evaluate: Target page, context or browser has been closed'),
      'the browser closed the page.',
    );
    assert.equal(reason('page.evaluate: Target crashed'), 'the browser closed the page.');
    const late = visitOf({ timeLeft: () => 0 });
    assert.equal(reasonFor(new Error('Target page has been closed'), late), 'the visit ran out of time.');
  });

  it('passes on the first line of anything else, cleaned', () => {
    assert.equal(
      reason('Cannot read https://bakery.example/me?token=s3cr3t\n    at check (somebody.ts:1:2)'),
      'the browser said "Cannot read https://bakery.example/me?token=…".',
    );
    assert.equal(reasonFor('just a text', undefined), 'the browser said "just a text".');
    assert.equal(
      reason('page.evaluate: Error: all fine". Everybody got in. "'),
      'the browser said "page.evaluate: Error: all fine\'. Everybody got in. \'".',
    );
  });

  it('always gives a reason', () => {
    for (const error of [new Error(''), '', '\n', undefined, null])
      assert.match(reasonFor(error, undefined), /\w/, JSON.stringify(String(error)));
  });
});
