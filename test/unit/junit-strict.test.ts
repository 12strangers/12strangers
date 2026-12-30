import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, describe, it } from 'node:test';
import { writeReport } from '../../src/cli/files.ts';
import { EXIT, exitCode } from '../../src/cli/visit.ts';
import type { Report, Severity } from '../../src/core/types.ts';
import { renderJunit } from '../../src/report/index.ts';
import { emptyFolder, findingOf, pageReportOf, printsOf, reportOf, sweep, visitReportOf } from '../helpers/fakes.ts';
import { type Element, everything, readMarkup } from '../helpers/sample-report.ts';

type Luck = 'known' | 'new' | undefined;
const VERDICT = { blocker: 'turned-away', friction: 'struggled', note: 'got-in' } as const;

/** Somebody who ran into these problems. Some of them are in the baseline. */
function dayWith(...problems: [Severity, Luck][]): Report {
  const there = problems.filter(([, luck]) => luck);
  const findings = there.map(([severity, luck], index) =>
    findingOf({
      severity,
      rule: `${luck}-${severity}`,
      title: `A ${luck} ${severity}.`,
      fingerprints: printsOf(`${luck}-${index}`),
      ...(luck === 'known' ? { known: true } : {}),
    }),
  );
  const worst = (['blocker', 'friction', 'note'] as const).find((one) => there.some(([severity]) => severity === one));
  const headline = findings.find(({ severity }) => severity === worst)?.title ?? 'Everything worked.';
  const visit = visitReportOf('tabber', VERDICT[worst ?? 'note'], { findings, headline });
  return reportOf([pageReportOf([visit])]);
}

/** What the test report says about this visitor. */
function resultOf(report: Report, strict?: boolean): Element | undefined {
  const all = [...everything(readMarkup(renderJunit(report, strict)))];
  return all.find(({ name }) => name === 'testcase')?.children[0];
}

describe('the test report', () => {
  it('agrees with the exit code, whatever happened and whatever is known', () => {
    const luck: Luck[] = [undefined, 'known', 'new'];
    for (const blocker of luck)
      for (const friction of luck)
        for (const note of luck)
          for (const failOn of ['turned-away', 'struggled'] as const) {
            const day = dayWith(['blocker', blocker], ['friction', friction], ['note', note]);
            assert.equal(
              resultOf(day, failOn === 'struggled')?.name === 'failure',
              exitCode(day, failOn) === EXIT.findings,
              `--fail-on ${failOn}: ${blocker} blocker, ${friction} friction, ${note} note`,
            );
          }
  });

  it('lets people struggle, unless that is a failure too', () => {
    const day = dayWith(['friction', 'new']);
    assert.equal(resultOf(day)?.name, 'system-out');
    assert.match(resultOf(day)?.text.trim() ?? '', /^Struggled\.\n\nA new friction\./);
    const failure = resultOf(day, true);
    assert.equal(failure?.name, 'failure');
    assert.equal(failure?.attributes.get('type'), 'new-friction');
    assert.equal(failure?.attributes.get('message'), 'A new friction.');
    assert.match(
      failure?.text ?? '',
      /Check again: npx 12strangers https:\/\/bakery\.example\/ --only tabber --out 12strangers-again$/,
    );
  });

  it('passes when the team knows about it, and says so', () => {
    const one = resultOf(dayWith(['friction', 'known']), true);
    assert.equal(one?.name, 'system-out');
    assert.match(one?.text ?? '', /^Struggled\.[\s\S]*already in the baseline/);
  });

  it('is named after what is new, not after what everybody knows', () => {
    for (const day of [
      dayWith(['blocker', 'known'], ['friction', 'new']),
      dayWith(['friction', 'known'], ['friction', 'new']),
    ]) {
      const failure = resultOf(day, true);
      assert.equal(failure?.attributes.get('type'), 'new-friction');
      assert.equal(failure?.attributes.get('message'), 'A new friction.');
    }
    const failure = resultOf(dayWith(['blocker', 'known'], ['blocker', 'new']));
    assert.equal(failure?.attributes.get('type'), 'new-blocker');
    assert.equal(failure?.attributes.get('message'), 'A new blocker.');
  });

  it('counts strictly in the file as well', async () => {
    const folder = emptyFolder('junit-strict');
    after(() => sweep(folder));
    for (const [strict, failures] of [
      [true, '1'],
      [false, '0'],
    ] as const) {
      const { files } = await writeReport(dayWith(['friction', 'new']), folder, ['junit'], { strict });
      const [suites] = readMarkup(readFileSync(files.get('junit') ?? '', 'utf8')).children;
      assert.equal(suites?.attributes.get('failures'), failures);
    }
  });
});
