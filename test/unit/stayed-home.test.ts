import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import type { Report, VisitReport } from '../../src/core/types.ts';
import {
  renderAgent,
  renderHtml,
  renderJson,
  renderJunit,
  renderMarkdown,
  renderTerminal,
} from '../../src/report/index.ts';
import { nextStep } from '../../src/report/summary.ts';
import { pageReportOf, reportOf, visitReportOf } from '../helpers/fakes.ts';
import { type Element, everything, readMarkup, totalsOf } from '../helpers/sample-report.ts';
import { problemsWith } from '../helpers/schema.ts';

const WHY = 'this page comes from a development server (Vite), so it cannot tell us anything.';
/** On a development server the Old Phone would only measure the tools of the team. */
const atHome = visitReportOf('old-phone', 'unsure', {
  name: 'The Old Phone',
  headline: `We couldn't tell: ${WHY}`,
  stayedHome: true,
  durationMs: 0,
});
/** They went, and came back without an answer. */
const { stayedHome: _, ...wentThere } = { ...atHome, durationMs: 4000 };

const dayWith = (...pages: VisitReport[][]): Report => {
  const reports = pages.map((visits, index) => pageReportOf(visits, { url: `https://bakery.example/${index + 1}` }));
  return reportOf(reports, { totals: totalsOf(reports) });
};

const html = (report: Report): string => renderHtml(report, () => undefined);
const FORMATS: Record<string, (report: Report) => string> = {
  terminal: (report) => renderTerminal(report, { color: false, unicode: true, width: 200 }),
  agent: renderAgent,
  markdown: renderMarkdown,
  junit: renderJunit,
  html: (report) => readMarkup(html(report)).text,
};

describe('a stranger who stayed at home', () => {
  const others = [visitReportOf('blocker'), visitReportOf('tabber', 'struggled')];

  for (const [name, render] of Object.entries(FORMATS))
    it(`is there with the reason, and nobody is asked to send them again (${name})`, () => {
      const text = render(dayWith([atHome, ...others]));
      assert.ok(text.includes('The Old Phone'), text);
      assert.ok(text.replace(/[\\’]/g, (sign) => (sign === '’' ? "'" : '')).includes(WHY.slice(0, 40)), text);
      assert.doesNotMatch(text, /--only old-phone/);
      // The others are still sent again.
      assert.match(text, /--only tabber/);
    });

  it('has no command in the guest book, and everybody else who did not get in has one', () => {
    const partsOf = (entry: Element, kind: string): Element[] =>
      [...everything(entry)].filter((one) => one.attributes.get('class') === kind);
    const commandsOf = (report: Report): Record<string, number> => {
      const entries = [...everything(readMarkup(html(report)))].filter(({ name }) => name === 'article');
      return Object.fromEntries(
        entries.map((entry) => [partsOf(entry, 'name')[0]?.text, partsOf(entry, 'send').length]),
      );
    };
    const tabber = visitReportOf('tabber', 'struggled');
    assert.deepEqual(commandsOf(dayWith([atHome, tabber])), { 'The Old Phone': 0, 'The tabber': 1 });
    assert.deepEqual(commandsOf(dayWith([wentThere, tabber])), { 'The Old Phone': 1, 'The tabber': 1 });
  });

  it('would be sent again if they had been there', () => {
    // Without this, the tests above could pass for another reason.
    assert.match(renderAgent(dayWith([wentThere, ...others])), /--only old-phone/);
    assert.match(readMarkup(html(dayWith([wentThere, ...others]))).text, /--only old-phone/);
    assert.match(nextStep(dayWith([wentThere])).command, /--only old-phone/);
  });

  it('is nothing to repair', () => {
    const text = renderAgent(dayWith([atHome, visitReportOf('blocker')]));
    assert.match(text, /Nothing to repair\./);
    assert.doesNotMatch(text, /How to work through this/);
  });

  it('is skipped in the test report', () => {
    const cases = [...everything(readMarkup(renderJunit(dayWith([atHome, ...others]), true)))];
    const [skipped, ...more] = cases.filter(({ name }) => name === 'skipped');
    assert.equal(skipped?.attributes.get('message'), atHome.headline);
    assert.deepEqual(more, []);
  });

  it('is data that fits the schema', () => {
    const schema = JSON.parse(readFileSync(new URL('../../docs/report.schema.json', import.meta.url), 'utf8'));
    const report = JSON.parse(renderJson(dayWith([atHome, ...others])));
    assert.equal(report.pages[0].visits[0].stayedHome, true);
    assert.deepEqual(problemsWith(report, schema), []);
  });
});

describe('the next step', () => {
  const unsure = visitReportOf('night-owl', 'unsure', { name: 'The Night Owl' });

  it('leaves out who stayed at home', () => {
    assert.equal(nextStep(dayWith([atHome, visitReportOf('blocker')])).command, 'npx 12strangers init');
    assert.deepEqual(nextStep(dayWith([atHome, visitReportOf('tabber', 'struggled')])), {
      text: 'Start with The tabber, then send them again',
      command: 'npx 12strangers https://bakery.example/1 --only tabber --out 12strangers-again',
    });
    assert.deepEqual(nextStep(dayWith([atHome, unsure])), {
      text: 'Send The Night Owl once more',
      command: 'npx 12strangers https://bakery.example/1 --only night-owl --out 12strangers-again',
    });
  });

  it('does not praise a page that nobody has seen', () => {
    // For example: 12strangers http://localhost:5173 --only old-phone
    assert.deepEqual(nextStep(dayWith([atHome])), {
      text: 'Send somebody else',
      command: 'npx 12strangers https://bakery.example/1',
    });
  });

  it('finds the page where they did go, when they stayed at home on another one', () => {
    for (const report of [dayWith([atHome], [wentThere]), dayWith([atHome, visitReportOf('blocker')], [wentThere])])
      assert.deepEqual(nextStep(report), {
        text: 'Send The Old Phone once more',
        command: 'npx 12strangers https://bakery.example/2 --only old-phone --out 12strangers-again',
      });
  });
});
