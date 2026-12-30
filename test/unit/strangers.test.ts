import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { COMMON_RULES } from '../../src/core/common.ts';
import type { Banner } from '../../src/core/consent.ts';
import type { Rule, Visit } from '../../src/core/types.ts';
import { YOU } from '../../src/core/you.ts';
import { decliner } from '../../src/strangers/decliner.ts';
import { STRANGERS } from '../../src/strangers/index.ts';
import { normalOf, requestOf, targetOf, visitOf } from '../helpers/fakes.ts';

const FOLDER = new URL('../../src/', import.meta.url);
const everybody = [YOU, ...STRANGERS];
const rules: { of: string; rule: Rule }[] = [
  ...COMMON_RULES.map((rule) => ({ of: 'common', rule })),
  ...STRANGERS.flatMap((who) => (who.rules ?? []).map((rule) => ({ of: who.id, rule }))),
];

/** Every sentence that ends up in front of a reader, with the place where it stands. */
const texts: { at: string; text: string; isTitle?: boolean }[] = [
  ...everybody.flatMap(({ id, name, line, why, welcome, source }) => [
    { at: `${id}.name`, text: name, isTitle: true },
    { at: `${id}.line`, text: line },
    { at: `${id}.why`, text: why },
    { at: `${id}.welcome`, text: welcome },
    ...(source ? [{ at: `${id}.source`, text: source.label, isTitle: true }] : []),
  ]),
  ...rules.flatMap(({ of, rule }) => [
    { at: `${of}/${rule.id}.title`, text: rule.title, isTitle: true },
    { at: `${of}/${rule.id}.means`, text: rule.means },
    { at: `${of}/${rule.id}.fix`, text: rule.fix },
    ...(rule.refs ?? []).map(({ label }) => ({ at: `${of}/${rule.id}.refs`, text: label, isTitle: true })),
  ]),
];
/** Code has its own rules. */
const prose = (text: string): string => text.replace(/`[^`]*`/g, 'code');
const wrong = (isWrong: (text: string) => boolean, among = texts): string[] =>
  among.filter(({ text }) => isWrong(text)).map(({ at, text }) => `${at}: ${text}`);

describe('the guest list', () => {
  it('has twelve strangers', () => {
    assert.equal(STRANGERS.length, 12);
  });

  it('knows everybody and every rule by one name', () => {
    for (const names of [
      everybody.map((who) => who.id),
      everybody.map((who) => who.name),
      everybody.map((who) => who.line),
      rules.map(({ rule }) => rule.id),
      rules.map(({ rule }) => rule.title),
    ])
      assert.deepEqual(names, [...new Set(names)]);
    for (const id of [...everybody.map((who) => who.id), ...rules.map(({ rule }) => rule.id)])
      assert.match(id, /^[a-z\d]+(-[a-z\d]+)*$/, id);
    // "12strangers explain <id>" takes both, so no rule may have the name of a stranger.
    const ids = new Set(everybody.map((who) => who.id));
    assert.deepEqual(
      rules.filter(({ rule }) => ids.has(rule.id)),
      [],
    );
  });

  it('says everything there is to say', () => {
    assert.deepEqual(
      wrong((text) => text.length < 3 || text !== text.trim() || /\s{2}|\n/.test(text)),
      [],
    );
    for (const { rule } of rules) {
      assert.ok(['blocker', 'friction', 'note'].includes(rule.severity), rule.id);
      if (rule.example) assert.ok(rule.example.before && rule.example.after && rule.example.lang, rule.id);
    }
  });

  it('only leaves out common checks that exist', () => {
    const known = new Set(COMMON_RULES.map((rule) => rule.id));
    for (const who of STRANGERS)
      for (const id of who.skipCommon ?? []) assert.ok(known.has(id), `${who.id} leaves out ${id}`);
  });

  it('declares every rule that it reports, and reports every rule that it declares', () => {
    for (const file of readdirSync(new URL('strangers/', FOLDER)).filter((name) => name !== 'index.ts')) {
      const who = STRANGERS.find(({ id }) => `${id}.ts` === file);
      assert.ok(who, `${file} is not on the list`);
      const code = readFileSync(new URL(`strangers/${file}`, FOLDER), 'utf8').replace(
        /^ {2}rules: \[[\s\S]*?^ {2}\],/m,
        '',
      );
      for (const { id } of who.rules ?? []) assert.ok(code.includes(`'${id}'`), `${who.id} never reports ${id}`);
      const known = new Set([...(who.rules ?? []), ...COMMON_RULES].map((rule) => rule.id));
      for (const [, id = ''] of code.matchAll(/\brule: '([^']+)'/g)) assert.ok(known.has(id), `${who.id}: ${id}`);
    }
  });
});

describe('the texts', () => {
  it('are calm: no exclamation marks, no em dashes, no emoji', () => {
    assert.deepEqual(
      wrong((text) => /[!\u2013\u2014\p{Extended_Pictographic}]/u.test(prose(text))),
      [],
    );
  });

  it('never pity anybody and never shout', () => {
    const words =
      /\bsuffer|\bvictim|\bafflicted|\bhandicapped|\bnormal people|wheelchair[- ]bound|\bthe (blind|deaf|disabled)\b/i;
    const hype =
      /\b(amazing|awesome|blazing|cutting-edge|effortless|powerful|revolutionary|seamless|supercharge|unleash)/i;
    assert.deepEqual(
      wrong((text) => words.test(text) || hype.test(text)),
      [],
    );
  });

  it('are in American English', () => {
    const british =
      /\b(\w*(colour|behaviour|favourite|humour)\w*|centre|grey|licence|catalogue|\w+(ise[ds]?|ising)|unlabelled|labelled|cancelled|travell\w+|whilst)\b/i;
    const fine =
      /\b(otherwise|noise|raises?|promised?s?|exercised?s?|precise|surprised?s?|advised?s?|rise|wise|likewise)\b/gi;
    assert.deepEqual(
      wrong((text) => british.test(prose(text).replace(fine, ''))),
      [],
    );
  });

  it('are whole sentences, and titles are not', () => {
    const sentences = texts.filter((one) => !one.isTitle);
    assert.deepEqual(
      wrong((text) => !/^["\p{Lu}\d]/u.test(text) || !/[.)]$/.test(text), sentences),
      [],
    );
    const titles = texts.filter((one) => one.isTitle);
    assert.deepEqual(
      wrong((text) => /[.:,;]$/.test(text), titles),
      [],
    );
  });

  it('close what they open', () => {
    const count = (text: string, sign: string): number => text.split(sign).length - 1;
    assert.deepEqual(
      wrong((text) => count(text, '`') % 2 === 1 || count(prose(text), '"') % 2 === 1),
      [],
    );
    assert.deepEqual(
      wrong((text) => count(prose(text), '(') !== count(prose(text), ')')),
      [],
    );
  });

  it('name a source for every number', () => {
    for (const { id, why, source } of STRANGERS)
      if (/\d/.test(prose(why))) assert.ok(source, `${id} has a number without a source: ${why}`);
  });

  it('link to addresses that are safe to open', () => {
    const links = [
      ...STRANGERS.flatMap(({ id, source }) => (source ? [{ at: id, url: source.url }] : [])),
      ...rules.flatMap(({ rule }) => (rule.refs ?? []).map(({ url }) => ({ at: rule.id, url }))),
    ];
    assert.ok(links.length > 12, String(links.length));
    for (const { at, url } of links) {
      const { protocol, hostname, username, searchParams } = new URL(url);
      assert.equal(protocol, 'https:', at);
      assert.ok(hostname.includes('.') && !username, at);
      assert.deepEqual(
        [...searchParams.keys()].filter((key) => /^utm_|clid$/.test(key)),
        [],
        at,
      );
      assert.equal(url, new URL(url).href, `${at}: the address should be written the way it is opened`);
    }
  });
});

describe('the decliner', () => {
  const banner = (rest: Partial<Banner> = {}) => ({
    text: 'We use cookies.',
    covers: 0.2,
    accept: targetOf('Accept all'),
    reject: targetOf('Reject all'),
    ...rest,
  });
  const GA = 'https://www.google-analytics.com/g/collect?v=2';

  interface Day {
    banner?: ReturnType<typeof banner> | Omit<ReturnType<typeof banner>, 'reject'>;
    noAt?: number;
    left?: 'stayed' | 'came back';
    /** A banner that shows up when the visit is nearly over. */
    late?: boolean;
    cookies?: string[];
    /** Cookies that were there before the visit, because somebody saved their login. */
    saved?: string[];
    requests?: [url: string, at: number][];
  }

  /** What the decliner makes of a visit that went like this. */
  async function judged({ cookies = [], saved = [], requests = [], late, ...answer }: Day) {
    const frame = { url: () => 'https://bakery.example/', evaluate: async () => (late ? banner() : undefined) };
    const visit = visitOf({
      notes: { answer: { exhibits: [], ...answer }, saved: new Set(saved.map((name) => `${name}=1`)) },
      page: { mainFrame: () => frame, frames: () => [frame] } as unknown as Visit['page'],
      context: { cookies: async () => cookies.map((name) => ({ name, value: '1' })) } as unknown as Visit['context'],
      requests: requests.map(([url, at]) => requestOf(url, { at })),
    });
    return { findings: (await decliner.check?.(visit, normalOf())) ?? [], welcome: visit.welcome };
  }
  const found = async (day: Day) => (await judged(day)).findings.map((finding) => finding.rule);

  it('is content when the page respects a no', async () => {
    assert.deepEqual(
      await found({ banner: banner(), noAt: 1000, requests: [['https://bakery.example/a.js', 2000]] }),
      [],
    );
  });

  it('only counts trackers that came after the no', async () => {
    assert.deepEqual(await found({ banner: banner(), noAt: 1000, requests: [[GA, 500]] }), []);
    const { findings } = await judged({
      banner: banner(),
      noAt: 1000,
      requests: [
        [GA, 500],
        [GA, 1500],
      ],
    });
    assert.deepEqual(
      findings.map(({ rule, title }) => [rule, title]),
      [['trackers-after-no', 'They pressed "Reject all", and Google Analytics loaded anyway.']],
    );
  });

  it('accepts services that do not follow people around', async () => {
    const requests: [string, number][] = [
      ['https://plausible.io/js/script.js', 2000],
      ['https://browser.sentry-cdn.com/8.0.0/bundle.min.js', 2000],
      ['https://cdn.cookielaw.org/consent/a.js', 2000],
      ['https://widget.intercom.io/widget/a', 2000],
      // Google's own message that somebody said no.
      ['https://www.google-analytics.com/g/collect?v=2&gcs=G100', 2000],
    ];
    assert.deepEqual(await found({ banner: banner(), noAt: 1000, requests }), []);
  });

  it('notices cookies that follow people around', async () => {
    for (const cookie of ['_ga', '_ga_ABC123', '_fbp', '_hjSessionUser_1', '__hstc', 'hubspotutk', '_clck', '_uetsid'])
      assert.deepEqual(await found({ banner: banner(), noAt: 1000, cookies: [cookie] }), ['trackers-after-no'], cookie);
  });

  it('does not blame the page for cookies that came with a saved login', async () => {
    const day = { banner: banner(), noAt: 1000, cookies: ['_ga', '_fbp'] };
    assert.deepEqual(await found({ ...day, saved: ['_ga', '_fbp'] }), []);
    assert.deepEqual(await found({ ...day, saved: ['_ga'] }), ['trackers-after-no']);
  });

  it('does not mind cookies that remember the no', async () => {
    for (const cookie of [
      'session',
      'OptanonConsent',
      'CookieConsent',
      '__hs_opt_out',
      '__hs_do_not_track',
      '__hs_cookie_cat_pref',
      '_hjOptOut',
      'optimizelyOptOut',
    ])
      assert.deepEqual(await found({ banner: banner(), noAt: 1000, cookies: [cookie] }), [], cookie);
  });

  it('tells a banner without a no from one that hides it', async () => {
    const { reject: _, ...onlyYes } = banner();
    const plain = await judged({ banner: onlyYes });
    assert.equal(plain.findings[0]?.title, 'The banner has "Accept all" and no way to say no.');
    assert.equal(plain.findings[0]?.severity, 'friction');
    const hidden = await judged({ banner: { ...onlyYes, settings: targetOf('Options') } });
    assert.equal(hidden.findings[0]?.title, 'The banner has "Accept all" but no "no", only "Options".');
    // A banner in front of everything keeps people out.
    assert.equal((await judged({ banner: { ...onlyYes, covers: 0.9 } })).findings[0]?.severity, 'blocker');
  });

  it('notices a banner that does not go away', async () => {
    const titleOf = async (left: 'stayed' | 'came back') =>
      (await judged({ banner: banner(), noAt: 1000, left })).findings.map(({ rule, title }) => [rule, title]);
    assert.deepEqual(await titleOf('stayed'), [
      ['banner-stays', 'They pressed "Reject all", and the banner is still there.'],
    ]);
    assert.deepEqual(await titleOf('came back'), [
      ['banner-stays', 'They pressed "Reject all", and the page asked again when they came back.'],
    ]);
  });

  it('does not say that nobody asked when the question came late', async () => {
    const { findings, welcome } = await judged({ requests: [[GA, 100]], late: true });
    assert.deepEqual(findings, []);
    assert.match(welcome ?? '', /came so late/);
  });

  it('only makes a note when nobody asked', async () => {
    const quiet = await judged({});
    assert.deepEqual(quiet.findings, []);
    assert.equal(quiet.welcome, 'Nobody asked about cookies, and no tracker showed up.');
    const { findings } = await judged({ requests: [[GA, 100]] });
    assert.deepEqual(
      findings.map(({ rule, title }) => [rule, title]),
      [['never-asked', 'Nobody asked, and Google Analytics loaded anyway.']],
    );
  });
});
