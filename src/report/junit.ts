/** The report as JUnit XML: a suite for each page, a test case for each stranger. */

import { inQuotes } from '../core/sentences.ts';
import type { Finding, PageReport, Report, VisitReport } from '../core/types.ts';
import { NAME, SEVERITY } from './brand.ts';
import { commandFor, nameOf, sortedFindings } from './summary.ts';
import { disarm, escapeXml, escapeXmlAttribute, oneLine, truncate } from './text.ts';

/** With `strict`, somebody who struggled is a failure as well, like with `--fail-on struggled`. */
export function renderJunit(report: Report, strict = false): string {
  const suites = report.pages.map((page) => suite(page, report, strict));
  const sum = (key: keyof Counts): number => suites.reduce((all, one) => all + one.counts[key], 0);
  const counts = { tests: sum('tests'), failures: sum('failures'), errors: sum('errors'), skipped: sum('skipped') };
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<testsuites name="${NAME}"${attributes(counts)} time="${seconds(report.durationMs)}">`,
    ...suites.map(({ xml }) => xml),
    '</testsuites>',
    '',
  ].join('\n');
}

interface Counts {
  tests: number;
  failures: number;
  errors: number;
  skipped: number;
}

const attributes = (counts: Counts): string =>
  ` tests="${counts.tests}" failures="${counts.failures}" errors="${counts.errors}" skipped="${counts.skipped}"`;

const seconds = (ms: number): string => (Number.isFinite(ms) && ms > 0 ? ms / 1000 : 0).toFixed(3);

type Kind = 'failure' | 'error' | 'skipped' | 'passed';

function suite(page: PageReport, report: Report, strict: boolean): { xml: string; counts: Counts } {
  const cases = page.normal.ok
    ? page.visits.map((visit) => visitCase(visit, page, report, strict))
    : [normalCase(page)];
  const many = (kind: Kind): number => cases.filter((one) => one.kind === kind).length;
  const counts = { tests: cases.length, failures: many('failure'), errors: many('error'), skipped: many('skipped') };
  const time = page.visits.reduce((all, visit) => all + Math.max(0, visit.durationMs || 0), 0);
  const started = new Date(report.startedAt);
  const stamp = Number.isNaN(started.getTime()) ? '' : ` timestamp="${started.toISOString().slice(0, 19)}"`;
  return {
    counts,
    xml:
      `  <testsuite name="${attribute(pageName(page))}"${attributes(counts)} time="${seconds(time)}"${stamp}>\n` +
      `${cases.map(({ xml }) => xml).join('\n')}\n  </testsuite>`,
  };
}

/** The same in every run, or test histories would start over: a folder gets a new port each time. */
const pageName = (page: PageReport): string => (page.target ? nameOf(page) : page.url);

function testCase(name: string, page: PageReport, ms: number, content: string): string {
  const open = `    <testcase name="${attribute(name)}" classname="${attribute(pageName(page))}" time="${seconds(ms)}"`;
  return content === '' ? `${open}/>` : `${open}>\n${content}\n    </testcase>`;
}

function normalCase(page: PageReport): { xml: string; kind: Kind } {
  const problem = oneLine(page.normal.problem ?? 'The page did not load.');
  const content = `      <error type="not-tested" message="${attribute(`Even a normal visitor couldn't get in. ${problem}`)}"/>`;
  return { kind: 'error', xml: testCase('You', page, 0, content) };
}

/**
 * Turned away is a failure, unless everything that stopped them is in the baseline: then the
 * run passes, and the test report has to agree with it.
 */
function visitCase(visit: VisitReport, page: PageReport, report: Report, strict: boolean): { xml: string; kind: Kind } {
  const findings = sortedFindings(visit);
  const text = findings.map(describe).join('\n\n');
  const again = `Check again: ${commandFor([page], [visit.id], report.options)}`;
  const body = (start: string): string =>
    escapeXml(disarm([start, text, again].filter((part) => part !== '').join('\n\n')));
  const serious = findings.filter(({ severity }) => severity === 'blocker' || (strict && severity === 'friction'));
  const known = serious.length > 0 && serious.every((finding) => finding.known);
  const fails = visit.verdict === 'turned-away' || (strict && visit.verdict === 'struggled');
  let kind: Kind = 'passed';
  let content = '';
  if (fails && !known) {
    kind = 'failure';
    // Named after what is new, because that is why it fails. The worst finding may be an old one.
    const first = serious.find((finding) => !finding.known) ?? findings[0];
    const message = first && serious.some((finding) => finding.known) ? first.title : visit.headline;
    content = `      <failure type="${attribute(first?.rule ?? visit.verdict)}" message="${attribute(message)}">${body('')}</failure>`;
  } else if (visit.verdict === 'unsure') {
    kind = 'skipped';
    content = `      <skipped message="${attribute(visit.headline)}"/>`;
  } else if (visit.verdict !== 'got-in' || findings.length > 0) {
    const word = { 'got-in': 'Got in', struggled: 'Struggled', 'turned-away': 'Turned away, as in the baseline' }[
      visit.verdict
    ];
    // The headline is usually the title of the worst finding, which comes next anyway.
    const said = findings.some(({ title }) => oneLine(title) === oneLine(visit.headline));
    content = `      <system-out>${body(said ? `${word}.` : `${word}. ${oneLine(visit.headline)}`)}</system-out>`;
  }
  return { kind, xml: testCase(visit.name, page, visit.durationMs, content) };
}

function describe(finding: Finding): string {
  const known = finding.known ? ', already in the baseline' : '';
  return [
    `${oneLine(finding.title)}`,
    `  ${SEVERITY[finding.severity].word}${known}. Rule: ${oneLine(finding.rule)}`,
    ...(finding.normally ? [`  Normally: ${oneLine(finding.normally)}`] : []),
    ...finding.facts.map(({ label, value }) => `  ${oneLine(label)}: ${oneLine(value)}`),
    ...finding.targets.map(({ role, name, selector }) => {
      const who = oneLine(name) === '' ? 'without a name' : inQuotes(oneLine(name));
      return `  Where: ${oneLine(role)} ${who}, ${oneLine(selector)}`;
    }),
    `  How to fix it: ${oneLine(finding.fix)}`,
  ].join('\n');
}

const attribute = (text: string): string => escapeXmlAttribute(truncate(oneLine(text), 600));
