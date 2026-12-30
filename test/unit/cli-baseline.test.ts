import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { openBaseline } from '../../src/cli/baseline.ts';
import { UsageError } from '../../src/core/options.ts';
import type { Report, Severity, VisitReport } from '../../src/core/types.ts';
import {
  emptyFolder,
  findingOf,
  pageReportOf,
  printsOf,
  reportOf,
  sweep,
  targetOf,
  visitReportOf,
} from '../helpers/fakes.ts';

const ROOM = emptyFolder('cli-baseline');
after(() => sweep(ROOM));

const found = (who: string, severity: Severity, ...ids: string[]): VisitReport =>
  visitReportOf(who, severity === 'blocker' ? 'turned-away' : 'struggled', {
    findings: ids.map((id) => findingOf({ severity, fingerprints: printsOf(id) })),
  });
const SHOP = 'https://bakery.example/shop';
const report = reportOf([
  pageReportOf(
    [found('tabber', 'blocker', 'ddd'), found('blocker', 'friction', 'bbb', 'aaa'), visitReportOf('listener')],
    {
      url: SHOP,
    },
  ),
  pageReportOf([found('tabber', 'friction', 'ccc')]),
]);

/** Writes down what a run found, on top of what is there already. */
const update = (name: string, day: Report): string => openBaseline(ROOM, name, true).update(day);
const read = (name: string): string => readFileSync(join(ROOM, name), 'utf8');
const idsIn = (name: string): string[] => openBaseline(ROOM, name).entries.map((entry) => entry.fingerprint);

describe('the baseline', () => {
  it('knows everything again that it wrote down, and how bad it was', () => {
    assert.equal(update('known.json', report), 'Wrote 4 entries to known.json, one for each element with a problem.');
    assert.deepEqual(
      Object.fromEntries(openBaseline(ROOM, 'known.json').entries.map((one) => [one.fingerprint, one.severity])),
      { aaa: 'friction', bbb: 'friction', ccc: 'friction', ddd: 'blocker' },
    );
  });

  it('is the same file when the same things are found in another order', () => {
    update('one.json', report);
    const reversed = report.pages.toReversed().map((page) => ({
      ...page,
      visits: page.visits.toReversed().map((visit) => ({ ...visit, findings: visit.findings.toReversed() })),
    }));
    update('other.json', { ...report, pages: reversed });
    assert.equal(read('other.json'), read('one.json'));
    // Also when it was written twice.
    update('one.json', report);
    assert.equal(read('one.json'), read('other.json'));
  });

  it('has one entry for each element, for people and for a diff', () => {
    const targets = [targetOf('Order'), targetOf('Menu')];
    const fingerprints = targets.map(({ name }) => ({ id: name.toLowerCase(), about: name }));
    const visit = visitReportOf('tabber', 'struggled', { findings: [findingOf({ targets, fingerprints })] });
    update('readable.json', reportOf([pageReportOf([visit], { url: 'http://127.0.0.1:51234/', target: './dist' })]));
    // What was typed, because a served folder has another port every time, and all of them are at home at "/".
    const entry = { severity: 'friction', page: './dist', stranger: 'tabber', rule: 'dead-control' };
    assert.deepEqual(JSON.parse(read('readable.json')), {
      version: 1,
      findings: [
        { fingerprint: 'menu', ...entry, about: 'Menu' },
        { fingerprint: 'order', ...entry, about: 'Order' },
      ],
    });
    assert.match(read('readable.json'), /^\{\n {2}"version": 1,\n[\s\S]*\n\}\n$/);
  });

  it('makes the folder it should be in', () => {
    update('new/folder/known.json', report);
    assert.equal(idsIn('new/folder/known.json').length, 4);
  });

  it('is empty when nothing was found', () => {
    const said = update('empty.json', reportOf([pageReportOf([visitReportOf('tabber')])]));
    assert.equal(said, 'Wrote an empty baseline to empty.json, because there is nothing to forgive.');
    assert.deepEqual(idsIn('empty.json'), []);
  });

  it('forgets what was repaired, and keeps what this run could not look at', () => {
    update('later.json', report);
    // Only The Tabber went to the shop again, and this time everything worked.
    const said = update('later.json', reportOf([pageReportOf([visitReportOf('tabber')], { url: SHOP })]));
    assert.deepEqual(idsIn('later.json').sort(), ['aaa', 'bbb', 'ccc']);
    assert.equal(
      said,
      'Wrote 3 entries to later.json, one for each element with a problem. 3 of them are from before, because this run could not check them.',
    );
    // They went, and came back without an answer.
    const unsure = [visitReportOf('blocker', 'unsure'), visitReportOf('listener')];
    update('later.json', reportOf([pageReportOf(unsure, { url: SHOP })]));
    assert.deepEqual(idsIn('later.json').sort(), ['aaa', 'bbb', 'ccc']);
    // The page itself did not open.
    const closed = pageReportOf([], { normal: { ok: false, words: 0, tried: [], problem: 'It is closed.' } });
    assert.equal(update('later.json', reportOf([closed])), 'I left later.json alone, because nobody could be judged.');
    assert.deepEqual(idsIn('later.json').sort(), ['aaa', 'bbb', 'ccc']);
  });

  it('remembers a known problem as bad as it is now', () => {
    update('worse.json', reportOf([pageReportOf([found('tabber', 'friction', 'aaa')])]));
    update('worse.json', reportOf([pageReportOf([found('tabber', 'blocker', 'aaa')])]));
    assert.deepEqual(
      openBaseline(ROOM, 'worse.json').entries.map((entry) => entry.severity),
      ['blocker'],
    );
  });

  it('remembers the worst of two pages that share an entry, whichever came first', () => {
    const pages = (['blocker', 'friction'] as const).map((severity) =>
      pageReportOf([found('tabber', severity, 'aaa')]),
    );
    for (const [name, order] of [
      ['worst-first.json', pages],
      ['worst-last.json', pages.toReversed()],
    ] as const) {
      update(name, reportOf([...order]));
      assert.deepEqual(
        openBaseline(ROOM, name).entries.map((entry) => entry.severity),
        ['blocker'],
      );
    }
  });

  it('keeps what a run was told to ignore', () => {
    update('ignored.json', reportOf([pageReportOf([found('tabber', 'friction', 'aaa')])]));
    const quiet = reportOf([pageReportOf([visitReportOf('tabber')])]);
    openBaseline(ROOM, 'ignored.json', true).update(quiet, ['dead-control']);
    assert.deepEqual(idsIn('ignored.json'), ['aaa']);
    openBaseline(ROOM, 'ignored.json', true).update(quiet, ['tiny-text']);
    assert.deepEqual(idsIn('ignored.json'), []);
  });

  it('keeps two folders with a page at the same address apart', () => {
    const at = (target: string, ...visits: VisitReport[]): Report =>
      reportOf([pageReportOf(visits, { url: 'http://127.0.0.1:5000/', target })]);
    update('apps.json', at('./shop', found('tabber', 'friction', 'aaa')));
    update('apps.json', at('./account', visitReportOf('tabber')));
    assert.deepEqual(idsIn('apps.json'), ['aaa']);
  });

  it('says how to make one when there is none', () => {
    const file = join(ROOM, 'missing.json');
    assert.throws(
      () => openBaseline(ROOM, 'missing.json'),
      new UsageError(`There is no baseline at ${file}. Create it with --update-baseline.`),
    );
    assert.deepEqual(openBaseline(ROOM, 'missing.json', true).entries, []);
  });

  it('never takes something else for a baseline, and never writes over it', () => {
    // Taking this for an empty baseline would fail the build for a reason nobody understands.
    for (const content of [
      ...['', '{', '[]', 'null', '{}', '{ "findings": {} }', '{ "findings": "none" }', '"text"'],
      ...['{ "findings": [null] }', '{ "findings": ["a"] }', '{ "findings": [{ "fingerprint": "a" }] }'],
    ]) {
      writeFileSync(join(ROOM, 'other-things.json'), content);
      for (const isUpdate of [false, true])
        assert.throws(
          () => openBaseline(ROOM, 'other-things.json', isUpdate),
          (error: Error) =>
            error instanceof UsageError && /is not a baseline, so I leave it alone\./.test(error.message),
          content,
        );
    }
  });

  it('survives an editor that adds a byte order mark', () => {
    update('marked.json', report);
    writeFileSync(join(ROOM, 'marked.json'), `\uFEFF${read('marked.json')}`);
    assert.equal(idsIn('marked.json').length, 4);
  });

  it('says in words why it could not be written', () => {
    mkdirSync(join(ROOM, 'site'));
    writeFileSync(join(ROOM, 'site', 'app.js'), '');
    assert.throws(
      () => update('site/app.js/known.json', report),
      (error: Error) =>
        error instanceof UsageError && /^I could not write site\/app\.js\/known\.json, because /.test(error.message),
    );
  });
});
