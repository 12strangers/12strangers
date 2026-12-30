/**
 * The summary in the terminal: who was turned away and why, then everybody else, then where
 * the report is and what to do next.
 *
 * Text from a visited page never starts a line, and what a build server would take for a
 * command is taken apart at the very end.
 */

import type { Fact, Finding, PageReport, Report, Verdict, VisitReport } from '../core/types.ts';
import { STATUS } from './brand.ts';
import {
  baselineSentence,
  bigSentence,
  brokenPages,
  byVerdict,
  landedSentence,
  nameOf,
  nextStep,
  pageSentence,
  pagesByNeed,
  problemsOf,
  smallSentence,
  sortedFindings,
} from './summary.ts';
import { columns, disarm, fit, oneLine, padEnd, wrap } from './text.ts';

export interface LineOptions {
  color: boolean;
  /** False for consoles that show boxes instead of symbols. */
  unicode: boolean;
  width: number;
  /** Only the word, for the live view, where the sentence comes later. */
  short?: boolean;
}

export interface TerminalOptions extends Omit<LineOptions, 'short'> {
  /** Where the report was written. A list names all files, the most useful one first. */
  files?: { html?: string } | readonly string[];
}

/** Margin, icon and a space. */
const INDENT = 4;
/** The longest of the twelve names fits with room to spare. */
const NAME_WIDTH = 18;
/** "couldn't tell" and two spaces. */
const STATUS_WIDTH = 15;
/** With less room than this for sentences, they go below the name. */
const NARROW = 34;
/** A sentence of ours fits, even on a narrow screen. An error message of the page may not. */
const MOST_LINES = 6;
const FACT_LINES = 2;
/** "  Report  ", "  Next    " and "  Explain " */
const LAST_INDENT = 10;

export function renderTerminal(report: Report, options: TerminalOptions): string {
  const look = lookFor(options);
  const [single] = report.pages;
  const lines = ['', ...look.wrap(bigSentence(report), 2).map((line) => `  ${look.bold(line)}`)];
  if (single && report.pages.length === 1) {
    lines.push(`  ${look.dim(look.fit(pageName(single), 2))}`, ...landed(single, look), ...pageLines(single, look));
  } else {
    if (brokenPages(report).length > 0) {
      lines.push(...look.wrap(smallSentence(report), 2).map((line) => `  ${look.dim(line)}`));
    }
    for (const page of pagesByNeed(report)) {
      lines.push('', `  ${look.bold(look.fit(pageName(page), 2))}`, ...landed(page, look));
      if (page.normal.ok) lines.push(`  ${look.dim(pageSentence(page))}`);
      lines.push(...pageLines(page, look, true));
    }
  }
  const known = baselineSentence(report);
  if (known !== '') lines.push('', ...look.wrap(known, 2).map((line) => `  ${line}`));
  lines.push(...lastLines(report, options, look), '');
  return `${disarm(lines.join('\n'))}\n`;
}

/** The whole address, because many terminals make a link of it. */
const pageName = (page: PageReport): string => words(page.target ? nameOf(page) : page.url);

const landed = (page: PageReport, look: Look): string[] => {
  const sentence = landedSentence(page);
  return sentence === '' ? [] : look.wrap(sentence, 2).map((line) => `  ${look.dim(line)}`);
};

/**
 * Page text on one line, with commands for build servers taken apart at the start of every
 * word. Later that would make the line longer than the window.
 */
const words = (text: string): string => disarm(oneLine(text)).replace(/(?<=\s):(?=:)/g, ': ');

/** One visit on one line. In a build log it says what happened, in the live view only how it went. */
export function renderVisitLine(visit: VisitReport, options: LineOptions): string {
  const look = lookFor(options);
  const { word } = STATUS[visit.verdict];
  const name = padEnd(fit(words(visit.name), NAME_WIDTH - 1, look.more), NAME_WIDTH);
  const start = `  ${look.icon(visit.verdict)} ${name}`;
  if (options.short) return `${start}${look.status(visit.verdict, word)}`;
  const status = padEnd(word, STATUS_WIDTH);
  const sentence = look.fit(words(visit.headline), INDENT + NAME_WIDTH + STATUS_WIDTH);
  return `${start}${look.status(visit.verdict, status)}${sentence}`.trimEnd();
}

// ---------------------------------------------------------------------------
// Pages and visits
// ---------------------------------------------------------------------------

/** With `brief`, everybody who got in is on one list, because ten pages of praise hide the rest. */
function pageLines(page: PageReport, look: Look, brief = false): string[] {
  if (!page.normal.ok) {
    return [
      '',
      ...look.block('turned-away', 'You', page.normal.problem ?? 'The page did not load.'),
      ...look
        .wrap('Nobody else was sent, because there is nothing to compare yet.', 2)
        .map((line) => `  ${look.dim(line)}`),
    ];
  }
  const lines: string[] = [];
  for (const [verdict, visits] of byVerdict(page.visits)) {
    const word = STATUS[verdict].word;
    const title = word.charAt(0).toUpperCase() + word.slice(1);
    lines.push('', `  ${look.bold(look.status(verdict, title))} ${look.dim(String(visits.length))}`);
    if (brief && verdict === 'got-in') lines.push(...arrivals(visits, look));
    else for (const visit of visits) lines.push(...(verdict === 'got-in' ? arrival : visitLines)(visit, look));
  }
  return lines;
}

function arrivals(visits: VisitReport[], look: Look): string[] {
  const names = visits.map((visit) => visit.name).join(', ');
  const notes = visits.flatMap(sortedFindings);
  return [
    ...look.wrap(names, INDENT),
    ...(notes.length > 0 ? look.wrap(`Worth knowing: ${ruleList(notes)}`, INDENT) : []),
  ].map((line) => `${' '.repeat(INDENT)}${look.dim(line)}`);
}

/** Whoever got in needs one line, and a second one only if they noticed something. */
function arrival(visit: VisitReport, look: Look): string[] {
  const name = padEnd(fit(words(visit.name), NAME_WIDTH - 1, look.more), NAME_WIDTH);
  const sentence = look.fit(words(visit.headline), INDENT + NAME_WIDTH);
  const notes = sortedFindings(visit);
  const rules = notes.length > 0 ? look.wrap(`Worth knowing: ${ruleList(notes)}`, look.left) : [];
  return [
    `  ${look.icon('got-in')} ${name}${sentence}`,
    ...rules.map((line) => `${' '.repeat(look.left)}${look.dim(line)}`),
  ];
}

function visitLines(visit: VisitReport, look: Look): string[] {
  const findings = sortedFindings(visit);
  const below = (text: string): string => `${' '.repeat(look.left)}${look.dim(text)}`;
  const fact = tellingFact(visit.headline, findings[0]);
  return [
    ...look.block(visit.verdict, visit.name, visit.headline),
    ...(fact ? look.lines(`${fact.label}: ${fact.value}`, look.left, FACT_LINES).map(below) : []),
    // Never shortened: half a rule id is of no use to `explain`.
    ...(findings.length > 0 ? look.wrap(ruleList(findings), look.left).map(below) : []),
  ];
}

/** An error message says most. Otherwise the first fact that the headline does not have yet. */
function tellingFact(headline: string, finding: Finding | undefined): Fact | undefined {
  const facts = finding?.facts ?? [];
  const said = oneLine(headline);
  // A list is often in the headline too, only with "and" before the last one.
  const isNew = ({ value }: Fact): boolean =>
    !oneLine(value)
      .split(', ')
      .every((part) => said.includes(part));
  return facts.find(({ label }) => /^errors?$/i.test(label)) ?? facts.find(isNew);
}

/** Rule ids, because `12strangers explain <rule>` takes them. */
function ruleList(findings: readonly Finding[]): string {
  const rules = new Map<string, boolean>();
  for (const finding of findings) {
    const rule = words(finding.rule);
    rules.set(rule, (rules.get(rule) ?? true) && finding.known === true);
  }
  return [...rules].map(([rule, known]) => (known ? `${rule} (known)` : rule)).join(', ');
}

// ---------------------------------------------------------------------------
// The end
// ---------------------------------------------------------------------------

function lastLines(report: Report, { files }: TerminalOptions, look: Look): string[] {
  const paths = files === undefined ? [] : 'length' in files ? files : files.html ? [files.html] : [];
  const lines = ['', ...paths.map((path, index) => `  ${index === 0 ? 'Report' : '      '}  ${oneLine(path)}`)];
  const next = nextStep(report);
  const [first = '', ...rest] = look.wrap(`${next.text}:`, LAST_INDENT);
  lines.push(`  Next    ${first}`, ...rest.map((line) => `${' '.repeat(LAST_INDENT)}${line}`));
  // The command stays in one piece, even when it is longer than the line, so it can be copied.
  lines.push(`${' '.repeat(LAST_INDENT)}${look.bold(next.command)}`);
  const [problem] = problemsOf(report);
  if (problem) lines.push(`  Explain npx 12strangers explain ${words(problem.finding.rule)}`);
  return lines;
}

// ---------------------------------------------------------------------------
// Looks
// ---------------------------------------------------------------------------

interface Look {
  /** Column where the sentences start. */
  left: number;
  more: string;
  bold(text: string): string;
  dim(text: string): string;
  status(verdict: Verdict, text: string): string;
  icon(verdict: Verdict): string;
  /** Shortens text that starts at column `from`. */
  fit(text: string, from: number): string;
  /** Text that starts at column `from`, on as many lines as it needs. */
  wrap(text: string, from: number): string[];
  /** The same, but at most so many lines. */
  lines(text: string, from: number, most: number): string[];
  /** Icon, name and a sentence that may take several lines. */
  block(verdict: Verdict, name: string, sentence: string): string[];
}

function lookFor({ color, unicode, width }: Omit<LineOptions, 'short'>): Look {
  const paint = (code: string, text: string): string =>
    color && text !== '' ? `\u001b[${code}m${text}\u001b[0m` : text;
  const more = unicode ? '…' : '...';
  const narrow = width - INDENT - NAME_WIDTH < NARROW;
  const left = narrow ? INDENT : INDENT + NAME_WIDTH;
  const look: Look = {
    left,
    more,
    bold: (text) => paint('1', text),
    dim: (text) => paint('2', text),
    status: (verdict, text) => paint(STATUS[verdict].ansi, text),
    icon: (verdict) => look.status(verdict, unicode ? STATUS[verdict].icon : STATUS[verdict].mark),
    fit: (text, from) => fit(text, Math.max(12, width - from), more),
    wrap: (text, from) => wrap(words(text), width - from),
    lines(text, from, most) {
      const all = look.wrap(text, from);
      const shown = all.slice(0, most);
      if (all.length > most) shown.push(`${fit(shown.pop() ?? '', width - from - columns(more), '')}${more}`);
      return shown;
    },
    block(verdict, name, sentence) {
      const shown = look.lines(sentence, left, MOST_LINES);
      const room = narrow ? width - INDENT : NAME_WIDTH - 1;
      const who = look.bold(padEnd(fit(words(name), room, more), narrow ? 0 : NAME_WIDTH));
      const [first = '', ...rest] = shown;
      const indented = (line: string): string => `${' '.repeat(left)}${line}`;
      return narrow
        ? [`  ${look.icon(verdict)} ${who}`, ...shown.map(indented)]
        : [`  ${look.icon(verdict)} ${who}${first}`, ...rest.map(indented)];
    },
  };
  return look;
}
