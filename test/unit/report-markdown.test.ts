import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Report } from '../../src/core/types.ts';
import { HOMEPAGE } from '../../src/project.ts';
import { renderMarkdown } from '../../src/report/index.ts';
import {
  closedReport,
  crowdedReport,
  folderReport,
  HOSTILE,
  halfClosedReport,
  happyReport,
  hostileReport,
  sampleReport,
  totalsOf,
} from '../helpers/sample-report.ts';

const EVERY: Record<string, Report> = {
  'a full run': sampleReport(),
  'everybody got in': happyReport(),
  'the page never opened': closedReport(),
  'one of two pages never opened': halfClosedReport(),
  'three pages, long names, 40 findings, guests': crowdedReport(),
  'hostile text everywhere': hostileReport(),
  'a folder': folderReport(),
};

/** What a Git host reads as Markdown: everything outside of code. Fails when a fence is never closed. */
function prose(markdown: string): string {
  const lines: string[] = [];
  let fence = '';
  for (const line of markdown.split('\n')) {
    const [mark = ''] = /^`{3,}/.exec(line) ?? [];
    if (fence !== '') {
      if (line === fence) fence = '';
    } else if (mark !== '') fence = mark;
    // This starts a block of HTML, where backticks and brackets mean nothing.
    else lines.push(line.startsWith('<details>') ? line.replace(/[`[\]]/g, '') : withoutCode(line));
  }
  assert.equal(fence, '', 'every fence is closed');
  return lines.join('\n');
}

function withoutCode(line: string): string {
  let out = '';
  let at = 0;
  while (at < line.length) {
    if (line[at] === '\\') {
      out += line.slice(at, at + 2);
      at += 2;
      continue;
    }
    const [run] = /^`+/.exec(line.slice(at)) ?? [];
    if (!run) {
      out += line[at++];
      continue;
    }
    const end = new RegExp(`(?<!\`)${run}(?!\`)`).exec(line.slice(at + run.length));
    assert.ok(end, `code is closed on its line: ${line}`);
    out += '␣';
    at += run.length + end.index + run.length;
  }
  return out;
}

describe('the pull request comment', () => {
  for (const [name, report] of Object.entries(EVERY)) {
    describe(name, () => {
      const markdown = renderMarkdown(report);
      const text = prose(markdown);

      it('only has HTML of its own', () => {
        const own = new RegExp(`</?(?:details|summary|b|span|sub)>|<a href="${HOMEPAGE}">|</a>`, 'g');
        assert.doesNotMatch(text.replace(own, ''), /[<>]/);
        assert.equal(text.split('<details>').length, text.split('</details>').length);
      });

      it('mentions nobody, links nowhere and shows no picture', () => {
        const plain = text
          .replace(/<span>[@#$:.-]<\/span>/g, '·')
          .replaceAll(HOMEPAGE, '')
          .replace(/\\./g, '·')
          .replace(/^#{2,3} /gm, '');
        assert.doesNotMatch(plain, /[@#$[\]`]|:\/\/|www\.|\bGH-\d/i);
      });

      it('keeps its table in shape', () => {
        const rows = text.split('\n').filter((line) => line.startsWith('|'));
        for (const row of rows) assert.equal(row.replace(/\\./g, '').split('|').length, 5, row);
      });

      it('fits into a comment', () => {
        assert.ok(markdown.length < 60_000, String(markdown.length));
        assert.doesNotMatch(markdown, /(?!\n)\p{Cc}/u);
      });
    });
  }

  it('starts with what happened, worst first', () => {
    const lines = renderMarkdown(sampleReport()).split('\n');
    assert.equal(lines[0], '## 4 of 12 strangers got in');
    const rows = lines.filter((line) => line.startsWith('| ')).slice(2);
    assert.match(rows[0] ?? '', /^\| 🔴 turned away \| \*\*The Blocker\*\* \| They pressed "Show delivery times"/);
    assert.match(rows.at(-1) ?? '', /^\| 🟢 got in \| \*\*The Calm One\*\*/);
    assert.equal(rows.length, 12);
  });

  it('has the details of every finding, with the element and the command', () => {
    const markdown = renderMarkdown(sampleReport());
    for (const text of [
      '<details><summary><b>The Blocker</b> turned away, 1 finding</summary>',
      'Stops them. Rule `dead-control`',
      '- Error: ReferenceError: gtag is not defined',
      '- Where: button "Show delivery times", `<button class="go" type="button" data-track="delivery_times">` at `main > section.hero button.go`',
      'Check again: `npx 12strangers http://127.0.0.1:4173/ --only blocker --out 12strangers-again`',
      'Worth knowing, already in your baseline. Rule `cut-off-label`',
      '! button, (no name)',
      'Send everybody again: `npx 12strangers http://127.0.0.1:4173/`',
    ]) {
      assert.ok(markdown.includes(text), text);
    }
  });

  it('leaves out politely what does not fit', () => {
    const { pages, ...rest } = crowdedReport();
    const many = Array.from({ length: 40 }, (_, i) =>
      pages.map((page) => ({ ...page, url: `${page.url}?page=${i}` })),
    ).flat();
    const report: Report = { ...rest, pages: many, totals: totalsOf(many) };
    const markdown = renderMarkdown(report);
    assert.ok(markdown.length < 60_000, String(markdown.length));
    prose(markdown);
    assert.match(markdown, /The pictures and everything that did not fit here are in the full report, `index\.html`\./);
  });

  it('puts the page that never opened first, with the command for exactly that page', () => {
    const markdown = renderMarkdown(halfClosedReport());
    assert.match(markdown, /^## 1 of 2 pages didn't open\n/);
    assert.ok(markdown.indexOf('### `https://crumb.example/order`') < markdown.indexOf('### `https://crumb.example/`'));
    assert.match(markdown, /then send them there: `npx 12strangers https:\/\/crumb\.example\/order`/);
    assert.doesNotMatch(markdown, /It works for you/);
  });

  it('names a folder and the demo without their dead address', () => {
    assert.match(renderMarkdown(folderReport()), /^`\.\/my site`/m);
    assert.match(renderMarkdown(folderReport('demo')), /^The demo bakery/m);
    for (const target of ['./my site', 'demo']) {
      assert.doesNotMatch(renderMarkdown(folderReport(target)), /127\.0\.0\.1:51234/);
    }
  });

  it('quotes long and hostile text as code that can not end early', () => {
    const report = sampleReport();
    const [visit] = report.pages[0]?.visits ?? [];
    assert.ok(visit?.findings[0]);
    visit.findings[0].exhibits = [
      { kind: 'text', caption: 'Everything', text: `a\n\`\`\`\n${HOSTILE.html}\n@everyone` },
    ];
    const markdown = renderMarkdown(report);
    assert.match(markdown, /\n````text\na\n```\n<img src=x onerror="alert\(1\)">/);
    assert.doesNotMatch(prose(markdown), /<img|@everyone/);
  });
});
