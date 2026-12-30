/**
 * The report for pull request comments and job summaries.
 *
 * A comment may hold 65,536 characters, so the most important things come first and the rest is
 * left out politely. Everything the page could have written is escaped: it can't mention
 * anybody, link anywhere, load a picture or break the table.
 */

import { inQuotes } from '../core/sentences.ts';
import type { Exhibit, Finding, PageReport, Report, VisitReport } from '../core/types.ts';
import { HOMEPAGE } from '../project.ts';
import { NAME, SEVERITY, STATUS } from './brand.ts';
import {
  baselineSentence,
  bigSentence,
  byVerdict,
  commandFor,
  isDemo,
  landedSentence,
  nameOf,
  nobodyWasSent,
  pageSentence,
  pagesByNeed,
  smallSentence,
  sortedFindings,
} from './summary.ts';
import { disarm, escapeMarkdown, markdownBlock, markdownCode, markdownHtml, oneLine, truncate } from './text.ts';

const LIMIT = 59_000;
/** Kept free for the last lines. */
const RESERVE = 900;

export function renderMarkdown(report: Report): string {
  return disarm(everything(report));
}

function everything(report: Report): string {
  const parts = [`## ${bigSentenceSafe(report)}`, '', introduction(report)];
  let used = parts.join('\n').length;
  let left = 0;
  const add = (text: string): boolean => {
    if (used + text.length + 2 > LIMIT - RESERVE) return false;
    parts.push('', text);
    used += text.length + 2;
    return true;
  };
  const several = report.pages.length > 1;
  // First what happened on every page, then the details, so a long page can't hide the next.
  for (const page of pagesByNeed(report)) if (!add(overview(page, report, several))) left++;
  for (const page of report.pages) {
    for (const [, visits] of byVerdict(page.normal.ok ? page.visits : [])) {
      for (const visit of visits) {
        if (visit.findings.length > 0 && !add(details(visit, page, report, several))) left++;
      }
    }
  }
  if (!nobodyWasSent(report)) {
    const more = left > 0 ? ' and everything that did not fit here' : '';
    parts.push('', `The pictures${more} are in the full report, \`index.html\`.`);
    const everybody = commandFor(report.pages, [], report.options);
    // With a long list of pages nobody would copy it from here, and it could break the limit.
    if (everybody.length < 500) parts.push('', `Send everybody again: ${markdownCode(everybody)}`);
  }
  parts.push(
    '',
    `<sub>Made by <a href="${HOMEPAGE}">${NAME}</a>. It does not replace testing with real people.</sub>`,
    '',
  );
  return parts.join('\n');
}

/** A single stranger is named in the headline, and custom ones choose their own name. */
const bigSentenceSafe = (report: Report): string => escapeMarkdown(truncate(bigSentence(report), 160));

function introduction(report: Report): string {
  const [first] = report.pages;
  const where = first && report.pages.length === 1 ? `${address(first)}` : `${report.pages.length} pages`;
  const all = report.pages.every((page) => page.normal.ok);
  const landed = first && report.pages.length === 1 ? escapeMarkdown(landedSentence(first)) : '';
  return [where, landed, all ? 'It works for you.' : '', smallSentence(report), baselineSentence(report)]
    .filter((part) => part !== '')
    .join('  \n')
    .trim();
}

/** As code, so no host makes a link of it. */
const address = (page: PageReport): string =>
  isDemo(page) ? nameOf(page) : markdownCode(truncate(page.target ? nameOf(page) : page.url, 300));

function overview(page: PageReport, report: Report, several: boolean): string {
  const sentences = `${pageSentence(page)} ${escapeMarkdown(landedSentence(page))}`.trim();
  const title = several ? [`### ${address(page)}`, '', sentences, ''] : [];
  if (!page.normal.ok) {
    const problem = escapeMarkdown(truncate(page.normal.problem ?? 'The page did not load.', 400));
    return [
      ...title,
      `**What happened:** ${problem}`,
      '',
      `Nobody else was sent. Fix this first, then send them there: ${markdownCode(commandFor([page], [], report.options))}`,
    ].join('\n');
  }
  const rows = byVerdict(page.visits).flatMap(([verdict, visits]) =>
    visits.map(
      (visit) =>
        `| ${STATUS[verdict].dot} ${STATUS[verdict].word} | **${escapeMarkdown(truncate(visit.name, 60))}** | ${escapeMarkdown(truncate(visit.headline, 260))} |`,
    ),
  );
  if (rows.length === 0) return [...title, 'Nobody was sent here.'].join('\n');
  return [...title, '| | Stranger | What happened |', '| :-- | :-- | :-- |', ...rows].join('\n');
}

// ---------------------------------------------------------------------------
// Details
// ---------------------------------------------------------------------------

const MOST_FINDINGS = 12;

function details(visit: VisitReport, page: PageReport, report: Report, several: boolean): string {
  const findings = sortedFindings(visit);
  const shown = findings.slice(0, MOST_FINDINGS);
  const many = `${findings.length} ${findings.length === 1 ? 'finding' : 'findings'}`;
  const where = several ? ` on ${markdownHtml(truncate(page.target ? nameOf(page) : page.url, 120))}` : '';
  return [
    `<details><summary><b>${markdownHtml(truncate(visit.name, 60))}</b> ${STATUS[visit.verdict].word}${where}, ${many}</summary>`,
    '',
    ...shown.flatMap((finding) => [...findingLines(finding), '']),
    ...(findings.length > shown.length ? [`${findings.length - shown.length} more in the full report.`, ''] : []),
    `Check again: ${markdownCode(commandFor([page], [visit.id], report.options))}`,
    '',
    '</details>',
  ].join('\n');
}

function findingLines(finding: Finding): string[] {
  const known = finding.known ? ', already in your baseline' : '';
  return [
    `**${escapeMarkdown(truncate(finding.title, 300))}**  `,
    `${SEVERITY[finding.severity].word}${known}. Rule ${markdownCode(finding.rule)}`,
    '',
    ...(finding.normally ? [`- Normally: ${escapeMarkdown(truncate(finding.normally, 300))}`] : []),
    ...finding.facts.map(
      ({ label, value }) => `- ${escapeMarkdown(truncate(label, 60))}: ${escapeMarkdown(truncate(value, 300))}`,
    ),
    ...finding.targets.slice(0, 6).map(({ role, name, selector, html }) => {
      const who = oneLine(name) === '' ? 'without a name' : escapeMarkdown(inQuotes(truncate(name, 100)));
      const tag = html ? `${markdownCode(truncate(html, 200))} at ` : '';
      return `- Where: ${escapeMarkdown(truncate(role, 40))} ${who}, ${tag}${markdownCode(truncate(selector, 300))}`;
    }),
    ...(finding.targets.length > 6 ? [`- Where: ${finding.targets.length - 6} more places`] : []),
    ...finding.exhibits.flatMap(exhibitLines),
    '',
    `**How to fix it:** ${advice(finding.fix)}`,
  ];
}

/** Pictures are in the full report. What can be read is quoted here. */
function exhibitLines(exhibit: Exhibit): string[] {
  if (exhibit.kind === 'text')
    return ['', `${escapeMarkdown(truncate(exhibit.caption, 200))}:`, '', markdownBlock(truncate(exhibit.text, 600))];
  if (exhibit.kind !== 'heard') return [];
  const lines = exhibit.lines.slice(0, 14).map(({ role, text, bad }) => {
    const said = oneLine(text) === '' ? '(no name)' : oneLine(text);
    return `${bad ? '! ' : '  '}${truncate(oneLine(role), 40)}, ${truncate(said, 120)}`;
  });
  return ['', `${escapeMarkdown(truncate(exhibit.caption, 200))}:`, '', markdownBlock(lines.join('\n'))];
}

/** Our own advice may hold code between backticks. Everything around it is still escaped. */
function advice(fix: string): string {
  return oneLine(truncate(fix, 900))
    .split(/(`[^`]+`)/)
    .map((part) => (/^`[^`]+`$/.test(part) ? markdownCode(part.slice(1, -1)) : spaced(part)))
    .join('');
}

/** Escaping trims, but the spaces next to code have to stay. */
function spaced(part: string): string {
  if (part.trim() === '') return part;
  const start = part.startsWith(' ') ? ' ' : '';
  const end = part.endsWith(' ') ? ' ' : '';
  return `${start}${escapeMarkdown(part)}${end}`;
}
