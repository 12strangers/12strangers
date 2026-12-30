import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { stripVTControlCharacters } from 'node:util';
import type { Report } from '../../src/core/types.ts';
import { renderTerminal, renderVisitLine, type TerminalOptions } from '../../src/report/index.ts';
import { columns } from '../../src/report/text.ts';
import {
  closedReport,
  crowdedReport,
  folderReport,
  HOSTILE,
  halfClosedReport,
  happyReport,
  hostileReport,
  reportOf,
  sampleReport,
} from '../helpers/sample-report.ts';

// biome-ignore lint/suspicious/noControlCharactersInRegex: every color starts with one
const COLOR_ON = /\u001b\[[1-9]\d*m/;

const PLAIN: TerminalOptions = { color: false, unicode: true, width: 80 };

const show = (report: Report, options: Partial<TerminalOptions> = {}): string =>
  renderTerminal(report, { ...PLAIN, ...options });

const EVERY = [
  sampleReport(),
  happyReport(),
  closedReport(),
  halfClosedReport(),
  crowdedReport(),
  hostileReport(),
  folderReport(),
];

describe('the summary in the terminal', () => {
  it('says who was turned away and why, before everything else', () => {
    assert.equal(
      show(sampleReport(), { files: { html: '12strangers-report/index.html' } }),
      `
  4 of 12 strangers got in
  http://127.0.0.1:4173/

  Turned away 4
  ✕ The Blocker       They pressed "Show delivery times" and nothing happened.
                      Error: ReferenceError: gtag is not defined
                      dead-control
  ✕ The Tabber        Focus got stuck at "Add to basket" after 8 presses of Tab.
                      Stuck at: button "Add to basket"
                      keyboard-trap, invisible-focus
  ✕ The Assistant     It got 6 of about 143 words.
                      Missing: Today's breads, Deliveries tomorrow, all prices
                      ai-sees-nothing
  ✕ The Real Name     The form says "O'Brien" and "Nguyễn" are not valid names.
                      Refused: O'Brien, Nguyễn, 李娜
                      name-refused

  Struggled 3
  ~ The Translator    They pressed "Add to basket" and the basket kept showing
                      the old text.
                      Error: NotFoundError: Failed to execute 'insertBefore' on
                      'Node': The node before which the new node is to be…
                      frozen-text, cut-off-label (known)
  ~ The Listener      3 controls have no name. They heard "button" each time.
                      How many: 3 of 14 controls
                      unnamed-control, unlabeled-field
  ~ The Old Phone     They waited 11.4 seconds for the first line of text.
                      Loaded by then: 6.1 MB, 5.2 MB of it JavaScript
                      slow-to-show

  Couldn't tell 1
  ? The Firewalled    We couldn't tell: the page took too long to answer.

  Got in 4
  ✓ The Decliner      Said no, and the page respected it.
  ✓ The Magnifier     Zoomed in as far as it goes and read everything in one co…
                      Worth knowing: zoom-locked
  ✓ The Night Owl     Read everything in the dark.
  ✓ The Calm One      Asked for less motion, and the page kept still without hi…

  Report  12strangers-report/index.html
  Next    Start with The Blocker, then send them again:
          npx 12strangers http://127.0.0.1:4173/ --only blocker --out 12strangers-again
  Explain npx 12strangers explain dead-control

`,
    );
  });

  it('fits into every window', () => {
    for (const report of EVERY) {
      for (const width of [40, 60, 80, 120]) {
        for (const unicode of [true, false]) {
          const text = show(report, { width, unicode });
          for (const line of text.split('\n')) {
            // A command stays in one piece, so it can be copied.
            if (/^(?: {2}Explain| {9}) npx /.test(line)) continue;
            assert.ok(columns(line) <= width, `${columns(line)} columns in ${width}: ${line}`);
          }
        }
      }
    }
  });

  it('adds a fact only when it says something new', () => {
    const report = reportOf('struggled');
    const [visit] = report.pages[0]?.visits ?? [];
    const [finding] = sampleReport().pages[0]?.visits[1]?.findings ?? [];
    assert.ok(visit && finding);
    visit.headline = 'They pressed "Reject all", and Hotjar and Facebook Pixel loaded anyway.';
    const loaded = { label: 'Loaded', value: 'Hotjar, Facebook Pixel' };
    visit.findings = [{ ...finding, facts: [loaded] }];
    assert.doesNotMatch(show(report), /Loaded:/);
    visit.findings = [{ ...finding, facts: [loaded, { label: 'After', value: '3 seconds' }] }];
    assert.match(show(report), /^ {22}After: 3 seconds$/m);
  });

  it('says what is new when there is a baseline', () => {
    const report = sampleReport();
    const visits = report.pages[0]?.visits ?? [];
    const problems = visits.flatMap(({ findings }) => findings.filter(({ severity }) => severity !== 'note'));
    assert.doesNotMatch(show(report), /baseline/);
    for (const finding of problems.slice(1)) finding.known = true;
    assert.match(show(report), /^ {2}1 problem is new\. \d+ others were in your baseline already\.$/m);
    // What is new comes first, also when something known is worse.
    const [fresh] = problems;
    assert.ok(fresh);
    assert.match(show(report), /^ {2}Next {4}Start with The Translator, then send them again:$/m);
    assert.match(show(report), new RegExp(`^ {2}Explain npx 12strangers explain ${fresh.rule}$`, 'm'));
    fresh.known = true;
    assert.match(show(report), /^ {2}Nothing is new\. All \d+ problems were in your baseline already\.$/m);
    assert.match(show(report), /^ {2}Next {4}Nothing is new\. When you have time, start with The Blocker, then send$/m);
  });

  it('says when the page sent everybody somewhere else', () => {
    const report = sampleReport();
    const [page] = report.pages;
    assert.ok(page);
    page.landed = 'http://127.0.0.1:4173/en/';
    assert.match(show(report), /^ {2}It sends everybody on to 127\.0\.0\.1:4173\/en\/, so this is about that page\.$/m);
  });

  it('breaks a headline that is longer than the window', () => {
    const report = reportOf('got-in');
    const [visit] = report.pages[0]?.visits ?? [];
    assert.ok(visit);
    visit.name = 'The Neighbor Who Only Ever Visits On A Tuesday';
    const [, first = '', second = ''] = show(report, { width: 40 }).split('\n');
    assert.match(first, /^ {2}The Neighbor/);
    assert.match(second, /^ {2}\S/);
    assert.ok(columns(first) <= 40 && columns(second) <= 40);
  });

  it('has no colors when nobody wants them, and the same words when somebody does', () => {
    for (const report of EVERY) {
      const plain = show(report);
      assert.doesNotMatch(plain, /\p{Cc}(?<!\n)/u);
      const colored = show(report, { color: true });
      assert.equal(stripVTControlCharacters(colored), plain);
      // Every color is switched off again before the line ends.
      for (const line of colored.split('\n')) {
        assert.equal(line.split('\u001b[0m').length, line.split(COLOR_ON).length, line);
      }
    }
  });

  it('only uses simple characters for old consoles', () => {
    const text = show(happyReport(), { unicode: false });
    assert.match(text, /^ {2}\+ The Translator/m);
    assert.doesNotMatch(text, /[^\n\u0020-\u007e]/);
  });

  it('never lets a page start a line or give a command to the build server', () => {
    const text = show(hostileReport());
    for (const line of text.split('\n')) assert.match(line, /^(?: {2}|$)/, line);
    assert.doesNotMatch(text, /^\s*::/m);
    assert.doesNotMatch(text, /##(?:\[|vso\[|teamcity\[)/i);
  });

  it('takes the files as one path or as a list', () => {
    assert.match(show(happyReport(), { files: { html: 'a/index.html' } }), /^ {2}Report {2}a\/index\.html$/m);
    assert.match(show(happyReport(), { files: ['a/index.html', 'a/card.png'] }), /a\/index\.html\n {10}a\/card\.png$/m);
    assert.doesNotMatch(show(happyReport()), /Report/);
    assert.doesNotMatch(show(happyReport(), { files: {} }), /Report/);
  });

  it('starts with the page that never opened', () => {
    assert.equal(
      show(halfClosedReport()).split('\n').slice(1, 12).join('\n'),
      `  1 of 2 pages didn't open
  On the other page, all 12 strangers got in.

  https://crumb.example/order

  ✕ You               It answered with "404 Not Found".
  Nobody else was sent, because there is nothing to compare yet.

  https://crumb.example/
  All 12 strangers got in.
`,
    );
    assert.match(
      show(halfClosedReport()),
      /First fix the page.*\n {10}npx 12strangers https:\/\/crumb\.example\/order\n/,
    );
  });

  it('calls a folder by its name', () => {
    const text = show(folderReport());
    assert.match(text, /^ {2}\.\/my site$/m);
    assert.match(text, /npx 12strangers "\.\/my site" --only blocker/);
    assert.doesNotMatch(text, /127\.0\.0\.1/);
  });
});

describe('one visit on one line', () => {
  const [, blocker] = sampleReport().pages[0]?.visits ?? [];
  assert.ok(blocker);

  it('says what happened, or in the live view only how it went', () => {
    assert.equal(
      renderVisitLine(blocker, PLAIN),
      '  ✕ The Blocker       turned away    They pressed "Show delivery times" and not…',
    );
    assert.equal(renderVisitLine(blocker, { ...PLAIN, short: true }), '  ✕ The Blocker       turned away');
    assert.equal(
      renderVisitLine(blocker, { ...PLAIN, unicode: false, short: true }),
      '  x The Blocker       turned away',
    );
  });

  it('stays on one line whatever the page wrote', () => {
    for (const text of Object.values(HOSTILE)) {
      const line = renderVisitLine({ ...blocker, name: text, headline: text }, PLAIN);
      assert.doesNotMatch(line, /\p{Cc}/u);
      assert.ok(columns(line) <= 80, line);
      assert.match(line, /^ {2}✕ /);
    }
  });
});
