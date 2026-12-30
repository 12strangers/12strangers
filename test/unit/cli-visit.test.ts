import assert from 'node:assert/strict';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { parse } from '../../src/cli/options.ts';
import { EXIT, exitCode, visitCommand } from '../../src/cli/visit.ts';
import { UsageError } from '../../src/core/options.ts';
import type { Finding, PageReport, Report, Severity, VisitReport } from '../../src/core/types.ts';
import { emptyFolder, findingOf, listenIn, pageReportOf, reportOf, sweep, visitReportOf } from '../helpers/fakes.ts';
import { totalsOf } from '../helpers/sample-report.ts';

const ROOM = emptyFolder('cli-visit');
after(() => sweep(ROOM));

const report = (pages: PageReport[], rest: Partial<Report> = {}): Report =>
  reportOf(pages, { totals: totalsOf(pages), ...rest });
const with1 = (severity: Severity, rest: Partial<Finding> = {}): VisitReport =>
  visitReportOf('tabber', severity === 'blocker' ? 'turned-away' : severity === 'friction' ? 'struggled' : 'got-in', {
    findings: [findingOf({ severity, ...rest })],
  });

describe('exitCode', () => {
  it('fits the worst new finding and what was asked for', () => {
    const { fine, findings } = EXIT;
    for (const [severity, turnedAway, struggled] of [
      ['blocker', findings, findings],
      ['friction', fine, findings],
      ['note', fine, fine],
    ] as const) {
      const day = report([pageReportOf([visitReportOf('blocker'), with1(severity)])]);
      assert.equal(exitCode(day, 'turned-away'), turnedAway, severity);
      assert.equal(exitCode(day, 'struggled'), struggled, severity);
      assert.equal(exitCode(day, 'never'), fine, severity);
    }
  });

  it('is fine when nothing was found', () => {
    const day = report([pageReportOf([visitReportOf('blocker'), visitReportOf('tabber')])]);
    for (const failOn of ['turned-away', 'struggled', 'never'] as const) assert.equal(exitCode(day, failOn), 0);
  });

  it('forgives what the team already knows, and nothing else', () => {
    assert.equal(exitCode(report([pageReportOf([with1('blocker', { known: true })])]), 'struggled'), EXIT.fine);
    assert.equal(exitCode(report([pageReportOf([with1('blocker')])]), 'struggled'), EXIT.findings);
    const both = visitReportOf('tabber', 'turned-away', {
      findings: [findingOf({ severity: 'blocker', known: true }), findingOf()],
    });
    assert.equal(exitCode(report([pageReportOf([both])]), 'turned-away'), EXIT.fine);
    assert.equal(exitCode(report([pageReportOf([both])]), 'struggled'), EXIT.findings);
  });

  it('counts every page', () => {
    const day = report([pageReportOf([visitReportOf('tabber')]), pageReportOf([with1('blocker')])]);
    assert.equal(exitCode(day, 'turned-away'), EXIT.findings);
  });

  it('never calls a page that nobody could test a success', () => {
    const closed = pageReportOf([], {
      normal: { ok: false, status: 500, words: 0, tried: [], problem: 'It is closed.' },
    });
    const open = pageReportOf([visitReportOf('tabber')]);
    const unsure = pageReportOf([visitReportOf('blocker', 'unsure'), visitReportOf('tabber', 'unsure')]);
    for (const failOn of ['turned-away', 'struggled', 'never'] as const) {
      assert.equal(exitCode(report([closed]), failOn), EXIT.untested);
      assert.equal(exitCode(report([open, closed]), failOn), EXIT.untested);
      assert.equal(exitCode(report([unsure]), failOn), EXIT.untested);
    }
  });

  it('notices when nobody could test one of several pages', () => {
    const good = pageReportOf([visitReportOf('blocker'), with1('friction')]);
    const unsure = pageReportOf([visitReportOf('blocker', 'unsure'), visitReportOf('tabber', 'unsure')]);
    assert.equal(exitCode(report([good, unsure]), 'turned-away'), EXIT.untested);
  });

  it('does not mind one visitor who could not tell', () => {
    const day = report([pageReportOf([visitReportOf('blocker', 'unsure'), visitReportOf('tabber')])]);
    assert.equal(exitCode(day, 'struggled'), EXIT.fine);
  });
});

describe('visitCommand', () => {
  let rooms = 0;
  /** What it says about a command that makes no sense, and whether it left anything behind. */
  async function complaintAbout(argv: string[], config?: object): Promise<string> {
    const folder = join(ROOM, String(rooms++));
    mkdirSync(folder);
    if (config) writeFileSync(join(folder, '12strangers.config.json'), JSON.stringify(config));
    const io = listenIn();
    try {
      await visitCommand(parse(argv), io, folder);
    } catch (error) {
      assert.ok(error instanceof UsageError, String(error));
      assert.ok(!existsSync(join(folder, '12strangers-report')), `${argv.join(' ')} made a folder`);
      assert.deepEqual(io.said, { out: '', err: '' });
      return error.message;
    }
    return '(no complaint)';
  }

  it('asks where to go', async () => {
    assert.match(await complaintAbout(['--json']), /^Where should they go\?/);
    assert.match(await complaintAbout(['--json'], { urls: [] }), /^Where should they go\?/);
  });

  // Nothing listens on port 1, so none of these could get far without a complaint.
  const HERE = 'http://127.0.0.1:1/';

  it('complains before it starts a browser or makes a folder', async () => {
    for (const [argv, expected] of [
      [[HERE, '--fail-on', 'always'], '--fail-on can be turned-away, struggled, never, not "always".'],
      [[HERE, '--format', 'pdf'], '--format can be html, json, markdown, junit, badge, text, agent, card, not "pdf".'],
      [[HERE, '--consent', 'yes'], '--consent can be accept, decline, ignore, not "yes".'],
      [[HERE, '--timeout', '5'], '--timeout needs a number from 20 to 600, not "5".'],
      [[HERE, '--max-steps', '51'], '--max-steps needs a number from 0 to 50, not "51".'],
      [[HERE, '--parallel', '0'], '--parallel needs a number from 1 to 12, not "0".'],
      [[HERE, '--wait', '0'], '--wait needs a number from 1 to 600, not "0".'],
      [[HERE, '--update-baseline'], '--update-baseline needs --baseline <file>, so I know where to write.'],
    ] as const)
      assert.equal(await complaintAbout([...argv]), expected);
    assert.match(await complaintAbout([HERE, '--baseline', 'nope.json']), /^There is no baseline at .*nope\.json\./);
    assert.match(await complaintAbout([HERE, '--header', 'nonsense']), /^--header needs a name and a value/);
    assert.match(await complaintAbout([HERE, '--config', 'nope.js']), /^There is no config file at/);
  });

  it('does not let the baseline and the report write over each other', async () => {
    const argv = [HERE, '--out', 'results', '--baseline', 'results/Report.json', '--update-baseline'];
    assert.equal(
      await complaintAbout(argv),
      'results/Report.json is where the report goes. Choose another name for the baseline.',
    );
  });

  it('leaves no folder behind when a name is wrong', async () => {
    assert.match(await complaintAbout([HERE, '--only', 'blockr']), /"blockr"\. Did you mean "blocker"\?$/);
    assert.match(await complaintAbout([HERE, '--ignore', 'dead-contorl']), /"dead-contorl"\. Did you mean/);
    assert.match(await complaintAbout([HERE, '--only', 'blocker', '--skip', 'blocker']), /[Nn]obody/);
    assert.match(await complaintAbout([HERE, '--storage-state', 'nope.json']), /^There is no saved login in/);
  });

  it('checks the config file before anything else', async () => {
    assert.match(await complaintAbout([HERE], { onyl: ['a'] }), /"onyl" is not a setting\. Did you mean "only"\?$/);
  });
});
