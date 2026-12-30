import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import type { Report } from '../../src/core/types.ts';
import { renderAgent, renderHtml, renderShareText } from '../../src/report/index.ts';
import { oneLine } from '../../src/report/text.ts';
import {
  closedReport,
  crowdedReport,
  type Element,
  everything,
  folderReport,
  HOSTILE,
  halfClosedReport,
  happyReport,
  hostileReport,
  readMarkup,
  reportOf,
  sampleReport,
  TINY_PNG,
} from '../helpers/sample-report.ts';

const render = (report: Report, read: (file: string) => Buffer | undefined = () => TINY_PNG): string =>
  renderHtml(report, read);

const find = (root: Element, name: string, kind?: string): Element[] =>
  [...everything(root)].filter(
    (one) => one.name === name && (kind === undefined || (one.attributes.get('class') ?? '').split(' ').includes(kind)),
  );

const attribute = (one: Element | undefined, name: string): string => one?.attributes.get(name) ?? '';

const EVERY: Record<string, Report> = {
  'a full run': sampleReport(),
  'everybody got in': happyReport(),
  'the page never opened': closedReport(),
  'one of two pages never opened': halfClosedReport(),
  'three pages, long names, 40 findings, guests': crowdedReport(),
  'hostile text everywhere': hostileReport(),
  'a folder': folderReport(),
  'only one stranger': reportOf('unsure'),
};

const PAGES = Object.entries(EVERY).map(([name, report]) => {
  const html = render(report);
  return { name, report, html, root: readMarkup(html) };
});

describe('the guest book', () => {
  for (const { name, html, root } of PAGES) {
    describe(name, () => {
      it('only has elements and attributes that can do nothing', () => {
        const elements =
          /^(?:html|head|meta|title|link|style|body|a|header|main|footer|nav|section|article|div|p|h[1-5]|ul|ol|li|dl|dt|dd|span|b|i|strong|bdi|code|pre|figure|figcaption|details|summary|img|svg|g|path|circle|rect|line|text)$/;
        const attributes =
          /^(?:lang|charset|http-equiv|content|name|rel|type|href|src|class|id|tabindex|role|aria-(?:hidden|label|labelledby)|focusable|alt|dir|value|xmlns|viewBox|width|height|overflow|x[12]?|y[12]?|r|rx|cx|cy|d|fill|fill-rule|opacity|transform|text-anchor|stroke|stroke-(?:width|linecap|linejoin))$/;
        for (const one of everything(root)) {
          assert.match(one.name, elements);
          for (const key of one.attributes.keys()) assert.match(key, attributes, `<${one.name} ${key}>`);
        }
      });

      it('has a policy that lets nothing through but its own style, fonts and pictures', () => {
        const [style, ...others] = find(root, 'style');
        assert.ok(style);
        assert.equal(others.length, 0);
        const hash = createHash('sha256').update(style.text, 'utf8').digest('base64');
        const policy = find(root, 'meta').find((meta) => attribute(meta, 'http-equiv') === 'Content-Security-Policy');
        assert.equal(
          attribute(policy, 'content'),
          `default-src 'none'; img-src data:; font-src data:; style-src 'sha256-${hash}'; base-uri 'none'; form-action 'none'`,
        );
        // A policy only counts for what comes after it.
        assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<title>'));
        for (const [, address = ''] of style.text.matchAll(/url\(([^)]*)\)/g))
          assert.match(address, /^data:font\/woff2;/);
        assert.doesNotMatch(style.text, /@import|\r/);
      });

      it('loads nothing from anywhere', () => {
        for (const one of find(root, 'img'))
          assert.match(attribute(one, 'src'), /^data:image\/(?:png|jpeg|webp);base64,/);
        for (const one of find(root, 'link')) assert.match(attribute(one, 'href'), /^data:image\/svg\+xml;base64,/);
      });

      it('only links to its own parts, the visited page and the project', () => {
        const ids = [...everything(root)].map((one) => attribute(one, 'id')).filter((id) => id !== '');
        assert.equal(new Set(ids).size, ids.length, 'ids are there once');
        for (const link of find(root, 'a')) {
          const href = attribute(link, 'href');
          if (href.startsWith('#')) assert.ok(ids.includes(href.slice(1)), `${href} leads nowhere`);
          else {
            assert.match(href, /^https?:\/\//);
            assert.equal(attribute(link, 'rel'), 'noreferrer');
          }
        }
        for (const one of everything(root)) {
          const label = attribute(one, 'aria-labelledby');
          if (label !== '') assert.ok(ids.includes(label), label);
        }
      });

      it('has landmarks, and headings that skip no level', () => {
        for (const landmark of ['header', 'main', 'footer']) assert.equal(find(root, landmark).length, 1, landmark);
        const levels = [...everything(root)].filter((one) => /^h\d$/.test(one.name)).map((one) => Number(one.name[1]));
        assert.equal(levels.filter((level) => level === 1).length, 1);
        levels.reduce((before, level) => {
          assert.ok(level <= before + 1, `h${level} after h${before}`);
          return level;
        }, 0);
      });

      it('describes every picture, and hides drawings that say nothing new', () => {
        for (const one of find(root, 'img')) assert.notEqual(attribute(one, 'alt').trim(), '');
        for (const one of find(root, 'svg')) {
          const inside = one.parent?.name === 'svg' || one.parent?.name === 'g';
          const named = attribute(one, 'role') === 'img' && attribute(one, 'aria-label') !== '';
          assert.ok(inside || named || attribute(one, 'aria-hidden') === 'true');
        }
      });

      it('nests nothing that a browser would move somewhere else', () => {
        const block = /^(?:p|div|ul|ol|dl|h\d|pre|figure|section|article|details|header|footer|main|nav)$/;
        for (const one of everything(root)) {
          if (!/^(?:p|h\d|span|b|a|summary|dt|figcaption)$/.test(one.name)) continue;
          for (const inner of everything(one)) {
            assert.doesNotMatch(inner.name, block, `<${inner.name}> in <${one.name}>`);
            if (one.name === 'a') assert.notEqual(inner.name, 'a');
          }
        }
      });

      it('is the same every time', () => {
        assert.equal(render(EVERY[name] ?? sampleReport()), html);
      });
    });
  }
});

const page = (name: keyof typeof EVERY & string): Element => {
  const one = PAGES.find((entry) => entry.name === name);
  assert.ok(one);
  return one.root;
};

describe('the opening scene', () => {
  it('says where, how it went, and leads to everybody', () => {
    const root = page('a full run');
    const [door] = find(root, 'header');
    assert.ok(door);
    assert.match(door.text, /127\.0\.0\.1:4173/);
    assert.equal(find(door, 'h1')[0]?.text, '4 of 12 strangers got in');
    assert.match(
      door.text,
      /It works for you\. 4 strangers were turned away and 3 struggled\. We couldn’t tell for 1\./,
    );
    const [crowd] = find(door, 'nav', 'lenses');
    assert.ok(crowd);
    assert.equal(find(crowd, 'a').length, 12);
    assert.match(crowd.text, /The Blocker turned away/);
  });

  it('does not claim that it works for you when it does not', () => {
    for (const name of ['the page never opened', 'one of two pages never opened']) {
      assert.doesNotMatch(find(page(name), 'header')[0]?.text ?? '', /It works/);
    }
  });

  it('has a page title that says it all', () => {
    assert.equal(find(page('a full run'), 'title')[0]?.text, '127.0.0.1:4173: 4 of 12 strangers got in');
  });
});

describe('the entries', () => {
  it('come in the order of need', () => {
    const groups = find(page('a full run'), 'section', 'group').map((group) => find(group, 'h2')[0]?.text);
    assert.deepEqual(groups, ['Turned away 4', 'Struggled 3', 'Couldn’t tell 1', 'Got in 4']);
  });

  it('show both sides, what was heard, what was read and where Tab went', () => {
    const root = page('a full run');
    const [pair] = find(root, 'figure', 'pair');
    assert.ok(pair);
    assert.match(pair.text, /You saw.*The Blocker saw/);
    assert.equal(find(pair, 'img').length, 2);
    const [heard] = find(root, 'figure', 'heard');
    assert.ok(heard);
    assert.equal(find(heard, 'li').length, 8);
    assert.equal(find(heard, 'li', 'bad').length, 4);
    const [raw] = find(root, 'figure', 'raw');
    assert.match(raw?.text ?? '', /Please enable JavaScript to continue\./);
    const [route] = find(root, 'figure', 'route');
    assert.ok(route);
    assert.equal(find(route, 'circle').length, 8);
    assert.deepEqual(
      find(route, 'li').map((stop) => stop.text),
      [
        'Breads',
        'Delivery',
        'About',
        'Order',
        'Basket (0)',
        'Show delivery times',
        "See today's breads",
        'Add to basketproblem',
      ],
    );
  });

  it('give the facts, the place, the repair, the rule and the command', () => {
    const entry = find(page('a full run'), 'article', 'entry').find((one) => attribute(one, 'id') === 'p1-blocker');
    assert.ok(entry);
    for (const text of [
      'Runs an ad blocker, so analytics and ad scripts never load.',
      'They pressed “Show delivery times” and nothing happened.',
      'Stops them',
      'ReferenceError: gtag is not defined',
      '<button class="go" type="button" data-track="delivery_times">',
      'main > section.hero button.go',
      'How to fix it',
      'dead-control',
      'npx 12strangers http://127.0.0.1:4173/ --only blocker --out 12strangers-again',
      'npx 12strangers explain dead-control',
    ]) {
      assert.ok(entry.text.includes(text), text);
    }
    // The headline is the title of the worst finding, and nobody wants to read it twice.
    assert.equal(entry.text.split('They pressed').length, 2);
  });

  it('mark what was already known', () => {
    assert.match(page('a full run').text, /Worth knowing, already in your baseline/);
  });

  it('fold what is too much', () => {
    const root = page('three pages, long names, 40 findings, guests');
    assert.ok(find(root, 'summary').some((one) => one.text === '35 more findings'));
  });

  it('show the same proof only once', () => {
    const report = reportOf('turned-away');
    const visit = report.pages[0]?.visits[0];
    const proof = sampleReport().pages[0]?.visits[1]?.findings[0];
    assert.ok(visit && proof);
    visit.findings = [proof, { ...proof, title: 'And it happened again.' }];
    const root = readMarkup(render(report));
    assert.equal(find(root, 'figure', 'pair').length, 1);
    assert.equal(find(root, 'p', 'again')[0]?.text, 'Shown above: After pressing “Show delivery times”');
  });

  it('mark no stop when all of them are bad, because the title says it', () => {
    const report = sampleReport();
    for (const visit of report.pages[0]?.visits ?? []) {
      for (const exhibit of visit.findings.flatMap(({ exhibits }) => exhibits)) {
        if (exhibit.kind === 'path') for (const stop of exhibit.stops) stop.bad = true;
      }
    }
    const [route] = find(readMarkup(render(report)), 'figure', 'route');
    assert.ok(route);
    assert.equal(find(route, 'li', 'bad').length, 0);
  });

  it('say what a missing picture would have shown', () => {
    const root = readMarkup(render(sampleReport(), () => undefined));
    assert.equal(find(root, 'img').length, 0);
    assert.match(root.text, /There is no picture here\. It would show this: The same page\. There is no panel/);
  });

  it('take only real pictures, whatever the file is called', () => {
    const kinds = (bytes: Buffer): string[] =>
      find(readMarkup(render(sampleReport(), () => bytes)), 'img').map((one) => attribute(one, 'src').slice(5, 16));
    assert.equal(kinds(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1]))[0], 'image/jpeg;');
    assert.equal(kinds(Buffer.from('RIFF0000WEBPVP8 '))[0], 'image/webp;');
    for (const text of ['<svg onload="alert(1)"/>', '<!DOCTYPE html><script>', '']) {
      assert.deepEqual(kinds(Buffer.from(text)), [], text);
    }
  });
});

describe('text from a visited page', () => {
  it('stays text', () => {
    const { text } = page('hostile text everywhere');
    for (const [name, one] of Object.entries(HOSTILE)) assert.ok(text.includes(oneLine(one)), name);
  });

  it('can not hide or turn around', () => {
    const { html } = PAGES.find(({ name }) => name === 'hostile text everywhere') ?? { html: '' };
    assert.doesNotMatch(
      html,
      /(?!\n)\p{Cc}|[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]|[\u{e0000}-\u{e0fff}]/u,
    );
  });

  it('reads from the right when it has to', () => {
    const root = page('three pages, long names, 40 findings, guests');
    assert.ok(find(root, 'bdi').some((one) => one.text === HOSTILE.arabic));
    assert.ok(find(root, 'pre').some((one) => attribute(one, 'dir') === 'auto' && one.text.includes(HOSTILE.hebrew)));
  });
});

describe('a folder and the demo', () => {
  it('have a name and no link, because their address is gone', () => {
    const root = page('a folder');
    assert.equal(find(root, 'p', 'plate')[0]?.text, './my site');
    for (const link of find(root, 'a')) assert.doesNotMatch(attribute(link, 'href'), /127\.0\.0\.1/);
    assert.match(root.text, /npx 12strangers ".\/my site" --only blocker/);
    const demo = readMarkup(render(folderReport('demo')));
    assert.equal(find(demo, 'p', 'plate')[0]?.text, 'The demo bakery');
    assert.match(demo.text, /npx 12strangers demo --only blocker/);
  });
});

describe('a page that never opened', () => {
  it('is said first, with the command for exactly that page', () => {
    const root = page('one of two pages never opened');
    assert.equal(find(root, 'h1')[0]?.text, '1 of 2 pages didn’t open');
    const [trouble] = find(root, 'div', 'trouble');
    assert.match(trouble?.text ?? '', /It answered with “404 Not Found”\. So nobody else was sent here\./);
    assert.match(trouble?.text ?? '', /npx 12strangers https:\/\/crumb\.example\/order$/);
  });

  it('is all there is to say when it was the only one', () => {
    const root = page('the page never opened');
    assert.equal(find(root, 'h1')[0]?.text, 'Even a normal visitor couldn’t get in');
    assert.match(
      root.text,
      /Nothing answered at 127\.0\.0\.1:4173\. Is the server running\? So nobody else was sent\./,
    );
    assert.equal(find(root, 'article').length, 0);
  });
});

describe('afterwards', () => {
  it('has the text for a coding agent and the result to share', () => {
    const report = sampleReport();
    const texts = find(page('a full run'), 'pre').map((one) => one.text);
    assert.ok(texts.includes(renderAgent(report)));
    assert.ok(texts.includes(renderShareText(report)));
  });

  it('says what it does not prove', () => {
    for (const { root } of PAGES) {
      assert.match(
        find(root, 'footer')[0]?.text ?? '',
        /not an accessibility audit, and it does not replace testing with real people/,
      );
    }
  });
});
