import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Report } from '../../src/core/types.ts';
import {
  bigSentence,
  commandFor,
  guests,
  linkTo,
  nameOf,
  nextStep,
  pageSentence,
  placeOf,
  publicName,
  smallSentence,
} from '../../src/report/summary.ts';
import {
  closedReport,
  crowdedReport,
  folderReport,
  HOSTILE,
  halfClosedReport,
  happyReport,
  reportOf,
  sampleReport,
} from '../helpers/sample-report.ts';

const says = (report: Report): [string, string] => [bigSentence(report), smallSentence(report)];

/** The sample at another address. */
function at(url: string, target?: string): Report {
  const report = sampleReport();
  return { ...report, pages: report.pages.map((page) => ({ ...page, url, ...(target ? { target } : {}) })) };
}

function commandAt(url: string, target?: string): string {
  return commandFor(at(url, target).pages).replace(/^npx 12strangers /, '');
}

describe('what the report says', () => {
  it('counts who got in', () => {
    assert.deepEqual(says(happyReport()), ['All 12 strangers got in', '']);
    assert.deepEqual(says(sampleReport()), [
      '4 of 12 strangers got in',
      "4 strangers were turned away and 3 struggled. We couldn't tell for 1.",
    ]);
    assert.deepEqual(says(reportOf('turned-away', 'struggled')), [
      'None of 2 strangers got in',
      '1 stranger was turned away and 1 struggled.',
    ]);
  });

  it('never says "none" about people it could not judge', () => {
    assert.deepEqual(says(reportOf('unsure', 'unsure')), ["We couldn't tell if anybody got in", '']);
    assert.deepEqual(says(reportOf('turned-away', 'unsure')), [
      '1 of 2 strangers was turned away',
      "We couldn't tell for 1 stranger.",
    ]);
    assert.deepEqual(says(reportOf('turned-away', 'struggled', 'struggled', 'unsure')), [
      '1 of 4 strangers was turned away',
      "2 strangers struggled. We couldn't tell for 1.",
    ]);
    assert.deepEqual(says(reportOf('struggled', 'unsure')), [
      '1 of 2 strangers struggled',
      "We couldn't tell for 1 stranger.",
    ]);
  });

  it('names the only one', () => {
    assert.deepEqual(says(reportOf('got-in')), ['The Translator got in', '']);
    assert.deepEqual(says(reportOf('struggled')), ['The Translator struggled', '']);
    assert.deepEqual(says(reportOf('turned-away')), ['The Translator was turned away', '']);
    assert.deepEqual(says(reportOf('unsure')), ["We couldn't tell for The Translator", '']);
  });

  it('puts a page that never opened before everything else', () => {
    assert.deepEqual(says(halfClosedReport()), [
      "1 of 2 pages didn't open",
      'On the other page, all 12 strangers got in.',
    ]);
    assert.deepEqual(says(closedReport()), ["Even a normal visitor couldn't get in", '']);
    assert.deepEqual(halfClosedReport().pages.map(pageSentence), [
      'All 12 strangers got in.',
      "Even a normal visitor couldn't get in.",
    ]);
  });

  it('takes the worst visit of each stranger', () => {
    const report = crowdedReport();
    const tabber = guests(report).filter(({ visit }) => visit.id === 'tabber');
    assert.deepEqual(
      tabber.map(({ page, visit }) => [page, visit.verdict]),
      [[1, 'turned-away']],
    );
    assert.equal(guests(report).length, report.totals.strangers);
  });
});

describe('what the page is called', () => {
  it('is its address, or what was typed instead', () => {
    const name = (url: string, target?: string): [string, string | undefined] => {
      const [page] = at(url, target).pages;
      assert.ok(page);
      return [nameOf(page), linkTo(page)];
    };
    assert.deepEqual(name('https://crumb.example/order'), ['crumb.example/order', 'https://crumb.example/order']);
    assert.deepEqual(name('http://127.0.0.1:51234/', './dist'), ['./dist', undefined]);
    assert.deepEqual(name('http://127.0.0.1:51234/', '.'), ['This folder', undefined]);
    assert.deepEqual(name('http://127.0.0.1:51234/', 'demo'), ['The demo bakery', undefined]);
    assert.deepEqual(name('http://127.0.0.1:51234/', 'demo --fixed'), ['The repaired demo bakery', undefined]);
  });

  it('is no link when a part of the address is hidden, because it would lead somewhere else', () => {
    const [page] = at('https://crumb.example/order?table=…').pages;
    assert.ok(page);
    assert.equal(nameOf(page), 'crumb.example/order?table=…');
    assert.equal(linkTo(page), undefined);
  });

  it('counts pages when there are several', () => {
    assert.equal(placeOf(halfClosedReport()), 'crumb.example, 2 pages');
    assert.equal(placeOf(crowdedReport()), '3 pages');
  });

  it('never shows others a folder or an address on somebody’s own computer', () => {
    assert.deepEqual(publicName(at('https://crumb.example/order')), { name: 'crumb.example', from: 'address' });
    assert.deepEqual(publicName(folderReport()), { name: 'Crumb: bread by bike', from: 'title' });
    for (const host of ['localhost:3000', '127.0.0.1:4173', '[::1]:80', 'shop.localhost', '0.0.0.0:8080']) {
      assert.equal(publicName(at(`http://${host}/`)).name, 'Crumb: bread by bike', host);
    }
    assert.deepEqual(publicName(at('http://127.0.0.1:4173/', 'demo')), { name: 'the demo bakery', from: 'us' });
    assert.deepEqual(publicName(closedReport()), { name: 'my site', from: 'us' });
    assert.deepEqual(publicName(crowdedReport()).from, 'count');
  });
});

describe('the command to send somebody again', () => {
  it('has the address, in quotes when a shell would read something into it', () => {
    assert.equal(commandAt('https://crumb.example/'), 'https://crumb.example/');
    assert.equal(commandAt('https://crumb.example/a?b=c#d'), '"https://crumb.example/a?b=c#d"');
    assert.equal(commandAt('https://jane:secret@crumb.example/'), 'https://crumb.example/');
  });

  it('has what was typed instead of an address', () => {
    assert.equal(commandAt('http://127.0.0.1:51234/', './dist'), './dist');
    assert.equal(commandAt('http://127.0.0.1:51234/', './my site'), '"./my site"');
    assert.equal(commandAt('http://127.0.0.1:51234/', './it costs $5'), "'./it costs $5'");
    assert.equal(commandAt('http://127.0.0.1:51234/', 'demo'), 'demo');
    assert.equal(commandAt('http://127.0.0.1:51234/', 'demo --fixed'), 'demo --fixed');
  });

  it('asks for the address when a part of it is hidden, instead of leading to another page', () => {
    assert.equal(commandAt('https://crumb.example/order?table=…'), '"<the full address>"');
    assert.equal(commandAt('https://crumb.example/reset/…'), '"<the full address>"');
  });

  it('can never hold a second command', () => {
    const attacks = [
      ...Object.values(HOSTILE),
      '$(touch owned)',
      '`touch owned`',
      '"; touch owned; "',
      "'; touch owned; '",
      '" && touch owned && "',
      'a\ntouch owned',
      '%PATH%&touch owned',
    ];
    for (const text of attacks) {
      const typed = commandAt('http://127.0.0.1:51234/', `./${text}`);
      assert.match(typed, /^(?:[\p{L}\p{N}_./:@+-]+|"[^"$`\\!\n]*"|'[^'\n]*')$/u, JSON.stringify(text));
      const address = commandAt(`https://crumb.example/${text}`);
      assert.match(address, /^(?:[\w\-.~:/@%+,=]+|"[\w\-.~:/?#@%+,=[\]]+")$/, JSON.stringify(text));
    }
    assert.equal(commandFor(at('javascript:alert(1)').pages), 'npx 12strangers "<the full address>"');
    assert.equal(
      commandFor(at('https://a.example/').pages, ['a; b', '--x', 'tabber']),
      'npx 12strangers https://a.example/ --only tabber --out 12strangers-again',
    );
  });

  it('leaves the report alone that somebody is working through', () => {
    const { pages } = at('https://crumb.example/');
    assert.match(commandFor(pages, ['blocker']), / --only blocker --out 12strangers-again$/);
    // Everybody together write a new one, and that is the point.
    assert.equal(commandFor(pages), 'npx 12strangers https://crumb.example/');
  });
});

describe('the next step', () => {
  it('starts with whoever had it worst', () => {
    assert.deepEqual(nextStep(at('https://crumb.example/')), {
      text: 'Start with The Blocker, then send them again',
      command: 'npx 12strangers https://crumb.example/ --only blocker --out 12strangers-again',
    });
    assert.equal(nextStep(reportOf('got-in', 'unsure')).text, 'Send The Blocker once more');
  });

  it('is the page that did not open, with the command for exactly that page', () => {
    assert.deepEqual(nextStep(halfClosedReport()), {
      text: "First fix the page that didn't open, then send them there",
      command: 'npx 12strangers https://crumb.example/order',
    });
    assert.deepEqual(nextStep(closedReport()), {
      text: 'First fix that, then send them there',
      command: 'npx 12strangers http://127.0.0.1:4173/',
    });
  });

  it('is your own site after the demo, and every pull request when all is well', () => {
    assert.equal(nextStep(at('http://127.0.0.1:51234/', 'demo')).command, 'npx 12strangers https://your-site.com');
    assert.equal(nextStep(happyReport()).command, 'npx 12strangers init');
  });
});
