import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import type { Report } from '../../src/core/types.ts';
import { renderBadge, renderCard, renderShareText } from '../../src/report/index.ts';
import {
  closedReport,
  crowdedReport,
  type Element,
  everything,
  folderReport,
  halfClosedReport,
  happyReport,
  hostileReport,
  readMarkup,
  reportOf,
  sampleReport,
} from '../helpers/sample-report.ts';

function at(report: Report, url: string): Report {
  return { ...report, pages: report.pages.map((page) => ({ ...page, url })) };
}

const EVERY: Record<string, Report> = {
  'a full run': at(sampleReport(), 'https://crumb.example/order?table=…'),
  'everybody got in': at(happyReport(), 'https://crumb.example/'),
  'the page never opened': closedReport(),
  'one of two pages never opened': halfClosedReport(),
  'three pages': crowdedReport(),
  'hostile text': hostileReport(),
  'a folder': folderReport(),
  'the demo': folderReport('demo'),
  'only one stranger': reportOf('struggled'),
};

describe('the text to share', () => {
  it('is three short lines with a dot for each stranger', () => {
    assert.equal(
      renderShareText(EVERY['a full run'] as Report),
      `4 of 12 strangers got into crumb.example
🟠🔴🟢🔴🟠🟢🟠🔴⚪🟢🟢🔴
Your turn: npx 12strangers
`,
    );
    assert.match(
      renderShareText(EVERY['everybody got in'] as Report),
      /^All 12 strangers got into crumb\.example\n🟢{12}\n/u,
    );
    for (const [name, report] of Object.entries(EVERY)) {
      assert.ok(renderShareText(report).split('\n').length <= 4, name);
    }
  });

  it('names the only stranger, and says when we could not tell', () => {
    const first = (report: Report): string | undefined => renderShareText(report).split('\n')[0];
    assert.equal(first(reportOf('got-in')), 'The Translator got into crumb.example');
    assert.equal(first(reportOf('struggled')), 'The Translator struggled with crumb.example');
    assert.equal(first(reportOf('turned-away')), 'The Translator was turned away at crumb.example');
    assert.equal(first(reportOf('unsure')), "We couldn't tell if The Translator got into crumb.example");
    assert.equal(first(reportOf('unsure', 'unsure')), "We couldn't tell if anybody got into crumb.example");
    assert.equal(first(reportOf('struggled', 'turned-away')), 'None of 2 strangers got into crumb.example');
    // "None" would be a claim about the one we could not judge.
    assert.equal(first(reportOf('unsure', 'turned-away')), '1 of 2 strangers was turned away at crumb.example');
    assert.equal(first(reportOf('unsure', 'struggled')), '1 of 2 strangers struggled with crumb.example');
  });

  it('shows no green dots next to a page that never opened', () => {
    assert.equal(
      renderShareText(halfClosedReport()),
      "1 of 2 pages of crumb.example didn't open, not even for a normal visitor\nYour turn: npx 12strangers\n",
    );
    assert.match(renderShareText(crowdedReport()), /^1 of 3 pages didn't open, not even for a normal visitor\n/);
    assert.match(renderShareText(closedReport()), /^Even a normal visitor couldn't get into my site\n/);
  });
});

describe('what others get to see', () => {
  it('has no folder, no address of this computer and no path', () => {
    for (const [name, report] of Object.entries(EVERY)) {
      for (const text of [renderShareText(report), renderCard(report), renderBadge(report)]) {
        const words = text.replace(/<style>.*<\/style>/s, '');
        assert.doesNotMatch(words, /my site"|\.\/my site|127\.0\.0\.1|localhost|\/order|table=/, name);
      }
    }
    assert.match(renderShareText(folderReport()), /got into “Crumb: bread by bike”\n/);
    assert.match(renderShareText(folderReport('demo')), /got into the demo bakery\n/);
  });
});

const find = (root: Element, name: string): Element[] => [...everything(root)].filter((one) => one.name === name);
const kind = (one: Element): string => one.attributes.get('class') ?? '';

describe('the badge', () => {
  const words = (report: Report): string | undefined => find(readMarkup(renderBadge(report)), 'title')[0]?.text;

  it('says how many got in', () => {
    assert.equal(words(sampleReport()), '12 strangers: 4 got in');
    assert.equal(words(happyReport()), '12 strangers: all got in');
    assert.equal(words(reportOf('unsure')), "1 stranger: couldn't tell");
  });

  it('never looks like a success when a page did not open', () => {
    assert.equal(words(halfClosedReport()), "12 strangers: 1 page didn't open");
    assert.equal(words(closedReport()), '12 strangers: not tested');
    const colors = (report: Report): string => renderBadge(report);
    assert.match(colors(happyReport()), /#0B7A43/);
    assert.match(colors(halfClosedReport()), /#C2183A/);
    for (const report of [halfClosedReport(), closedReport()]) assert.doesNotMatch(colors(report), /#0B7A43/);
  });

  it('is a small picture that needs no font and holds no page text', () => {
    for (const report of Object.values(EVERY)) {
      const root = readMarkup(renderBadge(report));
      const [svg] = root.children;
      assert.equal(svg?.attributes.get('height'), '20');
      assert.ok(Number(svg?.attributes.get('width')) < 260);
      for (const { name } of everything(root)) assert.match(name, /^(?:svg|title|rect|path|circle|g)$/);
    }
  });
});

describe('the share card', () => {
  for (const [name, report] of Object.entries(EVERY)) {
    it(`loads and runs nothing: ${name}`, () => {
      const root = readMarkup(renderCard(report));
      const [style, ...others] = find(root, 'style');
      assert.ok(style);
      assert.equal(others.length, 0);
      const hash = createHash('sha256').update(style.text, 'utf8').digest('base64');
      assert.equal(
        find(root, 'meta')
          .find((meta) => meta.attributes.has('http-equiv'))
          ?.attributes.get('content'),
        `default-src 'none'; font-src data:; style-src 'sha256-${hash}'; base-uri 'none'; form-action 'none'`,
      );
      for (const one of everything(root)) {
        assert.match(one.name, /^(?:html|head|meta|title|style|body|div|p|h1|span|ul|li|svg|g|path|circle|rect)$/);
        for (const key of one.attributes.keys()) assert.doesNotMatch(key, /^(?:style|on.*|src|href)$/);
      }
    });
  }

  it('shows everybody at the door, the number and the host', () => {
    const root = readMarkup(renderCard(EVERY['a full run'] as Report));
    assert.equal(find(root, 'h1')[0]?.text, '4 of 12 strangers got in');
    assert.equal(find(root, 'p').find((one) => kind(one).startsWith('plate'))?.text, 'crumb.example');
    assert.equal(find(root, 'li').length, 12);
    assert.match(root.text, /npx 12strangers/);
  });

  it('shows one dark lens instead of the crowd when a page never opened', () => {
    const root = readMarkup(renderCard(halfClosedReport()));
    assert.equal(find(root, 'h1')[0]?.text, '1 of 2 pages didn’t open');
    assert.equal(find(root, 'li').length, 1);
    assert.doesNotMatch(renderCard(halfClosedReport()), /class="seal"/);
  });

  it('counts whoever does not fit', () => {
    const report = reportOf('got-in');
    const [page] = report.pages;
    const [visit] = page?.visits ?? [];
    assert.ok(page && visit);
    page.visits = Array.from({ length: 50 }, (_, i) => ({ ...visit, id: `guest-${i}` }));
    report.totals = { strangers: 50, gotIn: 50, struggled: 0, turnedAway: 0, unsure: 0 };
    const items = find(readMarkup(renderCard(report)), 'li');
    assert.equal(items.length, 35);
    assert.equal(items.at(-1)?.text, '+16');
  });

  it('keeps the end of a long host name, because that says whose it is', () => {
    const host = 'a-very-long-subdomain-that-goes-on-and-on.preview.bakery-example.com';
    const root = readMarkup(renderCard(at(sampleReport(), `https://${host}/`)));
    assert.match(find(root, 'p')[0]?.text ?? '', /^…[\w.-]*bakery-example\.com$/);
  });
});
