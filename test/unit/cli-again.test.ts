import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { GROUPS, parse } from '../../src/cli/options.ts';
import { sameAgain } from '../../src/cli/visit.ts';
import type { Report } from '../../src/core/types.ts';
import {
  renderAgent,
  renderHtml,
  renderJson,
  renderJunit,
  renderMarkdown,
  renderTerminal,
} from '../../src/report/index.ts';
import { commandFor } from '../../src/report/summary.ts';
import { closedReport, everything, halfClosedReport, readMarkup, sampleReport } from '../helpers/sample-report.ts';
import { problemsWith } from '../helpers/schema.ts';

const HERE = 'https://bakery.example/';
const again = (...argv: string[]): string[] => sameAgain(parse([HERE, ...argv]));

/** Splits a command like a shell does, and refuses what a shell would not take literally. */
function wordsOf(command: string): string[] {
  const words = command.match(/(?:"[^"$`\\!]*"|'[^']*'|[^\s"'$`\\!&|;<>()*?[\]{}~#]+)+/g) ?? [];
  assert.equal(words.join(' '), command, 'a shell would read something else');
  return words.map((word) => word.replace(/"([^"]*)"|'([^']*)'/g, (_, double, single) => double ?? single));
}

describe('sameAgain', () => {
  it('leaves out where in their own folder somebody keeps a browser', () => {
    assert.deepEqual(again('--browser', join(homedir(), 'apps', 'chrome.exe')), ['--browser', '<path>']);
    assert.deepEqual(again('--browser', 'msedge'), ['--browser', 'msedge']);
  });

  it('repeats what changes a visit, and nothing else', () => {
    assert.deepEqual(again(), []);
    const typed = [
      '--timeout',
      '120',
      '--json',
      '--wait-for',
      '#app .ready',
      '--out',
      'here',
      '--allow-writes',
      '--open',
    ];
    assert.deepEqual(again(...typed), ['--wait-for', '#app .ready', '--allow-writes', '--timeout', '120']);
  });

  it('knows about every option, also about the next one that somebody adds', () => {
    const left = GROUPS.flatMap((group) => group.options)
      .filter(({ name, value }) => again(value ? `--${name}=X: env:Y` : `--${name}`).length === 0)
      .map(({ name }) => name);
    assert.deepEqual(left, [
      // Who goes is said by the command itself.
      ...['only', 'skip'],
      // The server is up by now.
      'wait',
      // What a run prints and writes.
      ...['out', 'format', 'open', 'json', 'agent', 'quiet', 'fail-on', 'baseline', 'update-baseline'],
      // How it looks on the screen, and how long it takes.
      ...['headed', 'parallel'],
      ...['fixed', 'help', 'version'],
    ]);
  });

  it('never repeats the value of a header', () => {
    for (const header of [
      'Authorization: Bearer s3cr3t-bread',
      'Authorization:s3cr3t-bread',
      'X-Key:   s3cr3t-bread  ',
      'Cookie: theme=dark; session=s3cr3t-bread',
      'X-Time: 12:30:s3cr3t-bread',
      'X-Env: ENV:s3cr3t-bread',
      'X-Env: Bearer env:s3cr3t-bread',
    ])
      assert.deepEqual(again('--header', header), ['--header', `${header.split(':')[0]}: <value>`], header);
  });

  it('repeats the name of a variable, because that is no secret', () => {
    assert.deepEqual(again('--header', 'Authorization: env:TOKEN', '--header', 'X-Team: bread'), [
      ...['--header', 'Authorization: env:TOKEN'],
      ...['--header', 'X-Team: <value>'],
    ]);
  });

  it('shortens a full path, because it often contains the name of a person', () => {
    const folder = resolve('/work/shop');
    const typed = (path: string): string[] => sameAgain(parse([HERE, '--storage-state', path]), folder);
    assert.deepEqual(typed(join(homedir(), 'login.json')), ['--storage-state', 'login.json']);
    assert.deepEqual(typed(resolve('/work/login.json')), ['--storage-state', '../login.json']);
    assert.deepEqual(typed(resolve(folder, 'secret/login.json')), ['--storage-state', './secret/login.json']);
    assert.deepEqual(typed('../login.json'), ['--storage-state', '../login.json']);
    assert.deepEqual(typed('login.json'), ['--storage-state', './login.json']);
  });

  it('can be typed again, whatever was in it', () => {
    for (const typed of [
      ['--wait-for', '#app .ready'],
      ['--wait-for', '[data-state="ready"]'],
      ['--wait-for', "[title='Bread'] > p"],
      ['--wait-for', ''],
      ['--wait-for=--app'],
      ['--wait-for', '$app `x` & !important'],
      ['--ignore', 'dead-control,blank-page', '--ignore', 'page-error'],
      ['--header', 'Authorization: env:TOKEN', '--header', 'X-Team: env:TEAM'],
      ['--header=-X-Odd: env:ODD'],
      ['--browser', 'C:\\Program Files\\Chromium\\chrome.exe'],
      ['--storage-state', './log in/état.json'],
      ['--config', './-odd.json', '--no-sandbox', '--allow-writes', '--consent', 'decline', '--max-steps', '0'],
    ]) {
      const before = parse([HERE, ...typed]);
      const command = commandFor(sampleReport().pages, ['tabber'], sameAgain(before));
      const [npx, name, ...rest] = wordsOf(command);
      assert.deepEqual([npx, name], ['npx', '12strangers']);
      const after = parse(rest);
      assert.deepEqual([after.lists.get('only'), after.text.get('out')], [['tabber'], '12strangers-again']);
      after.lists.delete('only');
      after.text.delete('out');
      for (const part of ['text', 'lists', 'flags'] as const) assert.deepEqual(after[part], before[part], command);
    }
  });

  it('leaves a gap rather than a command that means something else', () => {
    const command = commandFor(sampleReport().pages, [], again('--wait-for', `[title="Baker's"]`));
    assert.equal(command, 'npx 12strangers http://127.0.0.1:4173/ --wait-for "<value>"');
  });
});

describe('the commands in a report', () => {
  const options = again('--header', 'Authorization: Bearer s3cr3t-bread', '--wait-for', '#app');
  const reports = [sampleReport(), closedReport(), halfClosedReport()].map(
    (report): Report => ({ ...report, options }),
  );
  const textOf = (markup: string): string =>
    // Commands stand in elements of their own, so they get lines of their own.
    [...everything(readMarkup(markup))]
      .filter(({ children }) => children.length < 2)
      .map(({ text }) => text)
      .join('\n');
  const FORMATS: Record<string, (report: Report) => string> = {
    terminal: (report) => renderTerminal(report, { color: false, unicode: true, width: 80 }),
    agent: renderAgent,
    markdown: renderMarkdown,
    junit: (report) => textOf(renderJunit(report)),
    html: (report) => textOf(renderHtml(report, () => undefined)),
  };

  for (const [name, render] of Object.entries(FORMATS))
    it(`send everybody in the same way again (${name})`, () => {
      let commands = 0;
      for (const report of reports) {
        const text = render(report);
        assert.doesNotMatch(text, /s3cr3t/);
        for (const [command] of text.matchAll(/npx 12strangers http.*/g)) {
          commands++;
          assert.ok(command.includes(' --header "Authorization: <value>" --wait-for "#app"'), command);
        }
      }
      assert.ok(commands > 0);
    });

  it('are data that fits the schema', () => {
    const source = readFileSync(new URL('../../docs/report.schema.json', import.meta.url), 'utf8');
    // The validator does not know this keyword. That there are options is checked below.
    const schema = JSON.parse(source, (key, value) => (key === 'minItems' ? undefined : value));
    for (const report of reports) {
      const text = renderJson(report);
      assert.doesNotMatch(text, /s3cr3t/);
      assert.deepEqual(JSON.parse(text).options, options);
      assert.deepEqual(problemsWith(JSON.parse(text), schema), []);
    }
  });
});
