/**
 * What a report says, before it is formatted. Every format takes its sentences, its order and
 * its commands from here, so the terminal, the guest book and the share text always agree.
 */

import { isLocal } from '../core/local.ts';
import type { Finding, PageReport, Report, Totals, Verdict, VisitReport } from '../core/types.ts';
import { VERDICT_ORDER } from './brand.ts';
import { cleanText, oneLine, safeUrl, shortAddress, truncate } from './text.ts';

/** One stranger and their worst visit in the whole report. */
export interface Guest {
  visit: VisitReport;
  /** Index of the page where it happened. */
  page: number;
}

const rank = (verdict: Verdict): number => VERDICT_ORDER.indexOf(verdict);

/** Every stranger once, in the order they came, with the visit that went worst. */
export function guests(report: Report): Guest[] {
  const list = new Map<string, Guest>();
  report.pages.forEach((page, index) => {
    for (const visit of page.visits) {
      const before = list.get(visit.id);
      if (!before) list.set(visit.id, { visit, page: index });
      else if (rank(visit.verdict) < rank(before.visit.verdict)) {
        // Replaced in place, so the order at the door stays.
        before.visit = visit;
        before.page = index;
      }
    }
  });
  return [...list.values()];
}

/** Visits sorted into verdicts, worst first. Empty groups are left out. */
export function byVerdict(visits: readonly VisitReport[]): [Verdict, VisitReport[]][] {
  return VERDICT_ORDER.map((verdict): [Verdict, VisitReport[]] => [
    verdict,
    visits.filter((visit) => visit.verdict === verdict),
  ]).filter(([, group]) => group.length > 0);
}

/** What is new comes before what the team knows already, and what is only worth knowing comes last. */
const urgency = ({ severity, known }: Finding): number =>
  severity === 'note' ? 4 : (known ? 2 : 0) + (severity === 'blocker' ? 0 : 1);

/** Findings with the ones that matter most first. */
export function sortedFindings(visit: VisitReport): Finding[] {
  return visit.findings.toSorted((a, b) => urgency(a) - urgency(b));
}

/** Something that has to be repaired, and where to read about it. */
export interface Problem {
  finding: Finding;
  visit: VisitReport;
  /** Index of the first page that has it. */
  page: number;
  /** On how many pages it is. */
  pages: number;
}

/** Everything that has to be repaired, in the order in which to do it. What several pages share is there once. */
export function problemsOf(report: Report): Problem[] {
  const found = new Map<string, Problem>();
  report.pages.forEach((page, index) => {
    const here = new Set<string>();
    for (const visit of page.visits)
      for (const finding of visit.findings) {
        const key = [visit.id, finding.rule, finding.title, finding.known === true].join('\n');
        if (finding.severity === 'note' || here.has(key)) continue;
        here.add(key);
        const before = found.get(key);
        if (before) before.pages++;
        else found.set(key, { finding, visit, page: index, pages: 1 });
      }
  });
  return [...found.values()].sort((a, b) => urgency(a.finding) - urgency(b.finding));
}

/** What the baseline knew. Empty when it knew nothing, or when there is none. */
export function baselineSentence(report: Report): string {
  const problems = problemsOf(report);
  const known = problems.filter(({ finding }) => finding.known).length;
  const fresh = problems.length - known;
  if (known === 0) return '';
  if (fresh === 0)
    return known === 1
      ? 'Nothing is new. The only problem was in your baseline already.'
      : `Nothing is new. All ${known} problems were in your baseline already.`;
  const news = fresh === 1 ? '1 problem is new.' : `${fresh} problems are new.`;
  return `${news} ${known === 1 ? '1 other was' : `${known} others were`} in your baseline already.`;
}

/** True when nobody was judged, because the page did not even open for a normal visitor. */
export function nobodyWasSent(report: Report): boolean {
  return report.totals.strangers === 0;
}

/** Pages that did not even open for a normal visitor. Worse than anything a stranger can run into. */
export function brokenPages(report: Report): PageReport[] {
  return report.pages.filter((page) => !page.normal.ok);
}

/** Every page, the ones that did not open first. */
export function pagesByNeed(report: Report): PageReport[] {
  return [...brokenPages(report), ...report.pages.filter((page) => page.normal.ok)];
}

/** The sentence in large letters. */
export function bigSentence(report: Report): string {
  const broken = brokenPages(report).length;
  if (nobodyWasSent(report)) return broken > 0 ? "Even a normal visitor couldn't get in" : 'Nobody was sent';
  return broken > 0 ? `${broken} of ${report.pages.length} pages didn't open` : everywhere(report);
}

/** How it went for the strangers, wherever they could be sent. */
const everywhere = (report: Report): string => resultSentence(report.totals, guests(report)[0]?.visit);

/** `first` is only needed when there was nobody else. */
function resultSentence(totals: Totals, first: VisitReport | undefined): string {
  const { strangers, gotIn, struggled, turnedAway, unsure } = totals;
  if (strangers === 1) {
    const name = oneLine(first?.name ?? 'The stranger');
    switch (first?.verdict) {
      case 'got-in':
        return `${name} got in`;
      case 'struggled':
        return `${name} struggled`;
      case 'turned-away':
        return `${name} was turned away`;
      default:
        return `We couldn't tell for ${name}`;
    }
  }
  if (gotIn === strangers) return `All ${strangers} strangers got in`;
  if (gotIn > 0) return `${gotIn} of ${strangers} strangers got in`;
  // "None" would be a claim about people we could not judge.
  if (unsure === strangers) return "We couldn't tell if anybody got in";
  if (unsure === 0) return `None of ${strangers} strangers got in`;
  return turnedAway > 0
    ? `${turnedAway} of ${strangers} strangers ${turnedAway === 1 ? 'was' : 'were'} turned away`
    : `${struggled} of ${strangers} strangers struggled`;
}

const people = (count: number): string => `${count} ${count === 1 ? 'stranger' : 'strangers'}`;

/** What the large letters leave out. Empty when everybody got in everywhere. */
export function smallSentence(report: Report): string {
  if (nobodyWasSent(report)) return '';
  const broken = brokenPages(report).length;
  if (broken === 0) return othersSentence(report);
  const opened = report.pages.length - broken;
  const result = everywhere(report).replace(/^(?:All|None|We)(?= )/, (word) => word.toLowerCase());
  return `On the other ${opened === 1 ? 'page' : `${opened} pages`}, ${result}. ${othersSentence(report)}`.trim();
}

/** What happened to everybody who did not simply get in. */
function othersSentence(report: Report): string {
  const { strangers, gotIn, turnedAway, struggled, unsure } = report.totals;
  // Some of it was said in the sentence before this one, see `resultSentence`.
  if (strangers === 1 || unsure === strangers) return '';
  const counted = gotIn === 0 && unsure > 0;
  const parts: string[] = [];
  if (turnedAway > 0 && !counted) {
    parts.push(`${people(turnedAway)} ${turnedAway === 1 ? 'was' : 'were'} turned away`);
  }
  if (struggled > 0 && !(counted && turnedAway === 0)) {
    parts.push(`${parts.length > 0 ? struggled : people(struggled)} struggled`);
  }
  const sentence = parts.length > 0 ? `${parts.join(' and ')}.` : '';
  if (unsure === 0) return sentence;
  return `${sentence} We couldn't tell for ${parts.length > 0 ? unsure : people(unsure)}.`.trim();
}

/** What to say about one page. */
export function pageSentence({ normal, visits }: PageReport): string {
  if (!normal.ok) return "Even a normal visitor couldn't get in.";
  if (visits.length === 0) return 'Nobody was sent here.';
  const many = (verdict: Verdict): number => visits.filter((visit) => visit.verdict === verdict).length;
  const totals: Totals = {
    strangers: visits.length,
    gotIn: many('got-in'),
    struggled: many('struggled'),
    turnedAway: many('turned-away'),
    unsure: many('unsure'),
  };
  return `${resultSentence(totals, visits[0])}.`;
}

// ---------------------------------------------------------------------------
// What to call the page
// ---------------------------------------------------------------------------

/** What can be typed instead of an address and is not a path. */
const DEMO: ReadonlyMap<string, string> = new Map([
  ['demo', 'The demo bakery'],
  ['demo --fixed', 'The repaired demo bakery'],
]);

export const isDemo = (page: PageReport): boolean => DEMO.has(page.target ?? '');

/**
 * What the reader calls the page: the folder they typed, or its address. A folder only had an
 * address while the strangers were there, and nobody should look for it afterwards.
 */
export function nameOf(page: PageReport): string {
  const typed = oneLine(page.target ?? '');
  if (typed === '') return shortAddress(page.url);
  return DEMO.get(typed) ?? (typed === '.' ? 'This folder' : typed);
}

/**
 * True when the report hides a part of the address, such as the value of a query. What is left
 * leads to another page, so it is neither a link nor something to put into a command.
 */
export const isShortened = ({ target, url }: PageReport): boolean => !target && url.includes('…');

/** The address to link to. Undefined when it is gone, incomplete, or not safe to link to. */
export function linkTo(page: PageReport): string | undefined {
  return page.target || isShortened(page) ? undefined : safeUrl(page.url);
}

/** Said next to the name of the page, because another one than people asked for was tested. */
export function landedSentence({ landed, target }: PageReport): string {
  if (landed === undefined) return '';
  // The address of a folder is only there while the strangers are.
  const place = target ? (URL.parse(landed)?.pathname ?? '') : shortAddress(landed);
  return `It sends everybody on to ${truncate(place, 160)}, so this is about that page.`;
}

/** Where the strangers went: one page, or the number of pages. */
export function placeOf(report: Report): string {
  const [first] = report.pages;
  if (!first) return 'No page';
  if (report.pages.length === 1) return nameOf(first);
  const pages = `${report.pages.length} pages`;
  const hosts = new Set(report.pages.map((page) => (page.target ? '' : URL.parse(page.url)?.host)));
  const [host] = hosts;
  return host && hosts.size === 1 ? `${host}, ${pages}` : pages;
}

export interface PublicName {
  name: string;
  /** Where the name is from: an address, the title of the page, words of our own, or a number of sites. */
  from: 'address' | 'title' | 'us' | 'count';
}

/**
 * What to call the site in front of others. A folder on somebody's disk or an address that only
 * works on one computer tells them nothing, so the page's own title stands in for it.
 */
export function publicName(report: Report): PublicName {
  const names = new Map<string, PublicName>();
  for (const page of report.pages) {
    const one = publicNameOf(page, report.pages.length === 1);
    names.set(one.name, one);
  }
  const [only] = names.values();
  return only && names.size === 1 ? only : { name: `${names.size} websites`, from: 'count' };
}

function publicNameOf(page: PageReport, alone: boolean): PublicName {
  const demo = DEMO.get(page.target ?? '');
  if (demo) return { name: demo.replace(/^The/, 'the'), from: 'us' };
  const url = URL.parse(page.url);
  // An address on this computer leads everybody else to theirs.
  if (!page.target && url && !isLocal(url.hostname)) return { name: url.host, from: 'address' };
  const title = oneLine(page.title);
  return alone && title !== '' ? { name: title, from: 'title' } : { name: 'my site', from: 'us' };
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

/** Letters that no shell gives a meaning. Everything else in an address is percent-encoded. */
const PLAIN = /[^\w\-.~:/?#@%+,=[\]]/gu;

/** The address with nothing in it but letters every shell and every reader takes as they are. */
export function plainAddress(address: string): string | undefined {
  try {
    const url = new URL(address);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    url.username = '';
    url.password = '';
    return url.href.replace(PLAIN, (char) =>
      [...new TextEncoder().encode(char)]
        .map((byte) => `%${byte.toString(16).toUpperCase().padStart(2, '0')}`)
        .join(''),
    );
  } catch {
    return undefined;
  }
}

/**
 * A path as one argument. Double quotes mean the same to every shell as long as nothing inside
 * them has a meaning of its own. Single quotes keep the rest as it is, except in cmd.exe.
 */
function quotedPath(path: string): string | undefined {
  if (cleanText(path) !== path || /[\n\t]/.test(path)) return undefined;
  if (/^[\p{L}\p{N}_./:@+-]+$/u.test(path)) return path;
  if (!/["$`\\!]/.test(path)) return `"${path}"`;
  return path.includes("'") ? undefined : `'${path}'`;
}

/** Stands in for an address we can't give. In quotes, or a shell would take it for a redirection. */
const FILL_IN = '"<the full address>"';

/** The page as it has to be typed to send somebody there again. */
function argumentFor(page: PageReport): string | undefined {
  const { target, url } = page;
  if (target) return DEMO.has(target) ? target : quotedPath(target);
  if (isShortened(page)) return FILL_IN;
  const plain = plainAddress(url);
  return plain && /[?#~[\]]/.test(plain) ? `"${plain}"` : plain;
}

/** Whoever sends a single one again is still working through the report about all of them. */
const ANOTHER_FOLDER = '--out 12strangers-again';

/**
 * The command that sends somebody again. Coding agents run it as it is, so neither an address
 * nor a folder may be able to end the argument and start a command of its own.
 */
export function commandFor(
  pages: readonly PageReport[],
  ids: readonly string[] = [],
  options: readonly string[] = [],
): string {
  const places = pages.map(argumentFor).filter((place) => place !== undefined);
  const only = ids.filter((id) => /^[a-z0-9][a-z0-9-]*$/i.test(id));
  return [
    'npx 12strangers',
    ...(places.length > 0 ? new Set(places) : [FILL_IN]),
    ...options.map((option) => quotedPath(option) ?? '"<value>"'),
    ...(only.length > 0 ? [`--only ${only.join(',')}`, ANOTHER_FOLDER] : []),
  ].join(' ');
}

/** The one thing to do next. */
export function nextStep(report: Report): { text: string; command: string } {
  const broken = brokenPages(report);
  if (broken.length > 0) {
    const what = nobodyWasSent(report) ? 'that' : broken.length === 1 ? "the page that didn't open" : 'these pages';
    return { text: `First fix ${what}, then send them there`, command: commandFor(broken, [], report.options) };
  }
  if (nobodyWasSent(report)) return { text: 'Send somebody', command: commandFor(report.pages, [], report.options) };
  if (report.pages.some(isDemo)) {
    return { text: 'Send them to your own site', command: 'npx 12strangers https://your-site.com' };
  }
  const again = ({ visit, page }: Guest): string =>
    commandFor(report.pages.slice(page, page + 1), [visit.id], report.options);
  const [first] = problemsOf(report);
  if (first) {
    const start = first.finding.known ? 'Nothing is new. When you have time, start' : 'Start';
    return { text: `${start} with ${oneLine(first.visit.name)}, then send them again`, command: again(first) };
  }
  // Whoever stayed at home on one page may have been to another.
  const pages = report.pages.map((page) => ({ ...page, visits: page.visits.filter((visit) => !visit.stayedHome) }));
  const open = guests({ ...report, pages }).find(({ visit }) => visit.verdict === 'unsure');
  if (open) return { text: `Send ${oneLine(open.visit.name)} once more`, command: again(open) };
  // Everybody stayed at home, so nobody knows yet.
  if (report.totals.gotIn === 0)
    return { text: 'Send somebody else', command: commandFor(report.pages, [], report.options) };
  return { text: 'Keep it that way. This checks every pull request', command: 'npx 12strangers init' };
}
