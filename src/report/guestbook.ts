/** The entries of the guest book: one for each visitor, the ones who couldn't get in first. */

import { withoutQuotes } from '../core/sentences.ts';
import type { Finding, PageReport, Report, Shot, TargetRef, Verdict, VisitReport } from '../core/types.ts';
import { SEVERITY, STATUS } from './brand.ts';
import { character } from './characters.ts';
import { filesIn, picture, renderExhibit, type Scene, sentence } from './exhibits.ts';
import { baselineSentence, byVerdict, commandFor, problemsOf, sortedFindings } from './summary.ts';
import { curly, escapeHtml, oneLine } from './text.ts';

/** What the entries need to know about the document they are in. */
export interface Book {
  report: Report;
  picture(shot: Shot): string | undefined;
  anchor(): string;
}

/** Heading level of the groups. One page: 2. Several pages have their own heading above: 3. */
type Level = 2 | 3;

const GROUP_NOTE: Record<Verdict, string> = {
  'turned-away': 'They couldn’t use the page.',
  struggled: 'They got through, but something was broken or painful for them.',
  unsure: 'We saw too little to judge. Take it as an open question, not as a yes.',
  'got-in': 'Nothing stood in their way.',
};

/** Findings and elements beyond these are folded. */
const OPEN_FINDINGS = 5;
const OPEN_TARGETS = 4;

export function visitId(page: number, visit: VisitReport): string {
  return `p${page + 1}-${visit.id.replace(/[^\w-]/g, '_')}`;
}

/** Icon and word together, never one of them. */
export function status(verdict: Verdict): string {
  const { word, path } = STATUS[verdict];
  return label(verdict, path, word);
}

const icon = (path: string): string =>
  `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="8"/><path d="${path}"/></svg>`;

const label = (tone: Verdict, path: string, word: string): string =>
  `<span class="status ${tone}">${icon(path)}${sentence(word)}</span>`;

/** All problems on one list. The entries below tell a story each, and here is where to start. */
export function renderProblems(report: Report): string {
  const problems = problemsOf(report);
  if (problems.length < 2) return '';
  const items = problems.map(({ finding, visit, page, pages }) => {
    const { tone, path, word } = SEVERITY[finding.severity];
    const where = pages > 1 ? `, on ${pages} pages` : '';
    const known = finding.known ? ', already in your baseline' : '';
    return (
      `<li><span class="status ${tone}">${icon(path)}</span><p><a href="#${visitId(page, visit)}">${sentence(finding.title)}</a>` +
      `<span>${sentence(`${visit.name}. ${word}${where}${known}.`)}</span></p></li>`
    );
  });
  const known = baselineSentence(report);
  return (
    `<section class="todo" aria-labelledby="todo"><h2 id="todo">What to repair<span class="count"> ${items.length}</span></h2>` +
    `<p>${known === '' ? 'What stops somebody comes first.' : sentence(known)}</p><ol>${items.join('')}</ol></section>`
  );
}

export function renderGroups(page: PageReport, index: number, level: Level, book: Book): string {
  return byVerdict(page.visits)
    .map(([verdict, visits]) => {
      const entries =
        verdict === 'got-in'
          ? `<div class="welcome">${visits.map((visit) => welcome(visit, index, level, book)).join('')}</div>`
          : visits.map((visit) => entry(visit, index, level, book)).join('');
      const id = `p${index + 1}-is-${verdict}`;
      return (
        `<section class="group" aria-labelledby="${id}"><div class="group-head">` +
        `<h${level} id="${id}">${sentence(capital(STATUS[verdict].word))}<span class="count"> ${visits.length}</span></h${level}>` +
        `<p>${GROUP_NOTE[verdict]}</p></div>${entries}<p class="back"><a href="#door">Back to the door</a></p></section>`
      );
    })
    .join('');
}

function entry(visit: VisitReport, index: number, level: Level, book: Book): string {
  const scene = sceneFor(visit, book);
  const findings = sortedFindings(visit);
  const shown = new Set(findings.flatMap(({ exhibits }) => exhibits.flatMap(filesIn)));
  const open = findings.slice(0, OPEN_FINDINGS);
  const others = findings.slice(OPEN_FINDINGS);
  // The headline is usually the worst finding. Then it is its title too, and is said only once.
  const same = sameText(findings[0]?.title ?? '', visit.headline);
  const headline = same ? `h${level + 2}` : 'p';
  const one = (finding: Finding): string => renderFinding(finding, level, same && finding === findings[0], scene);
  return (
    `<article class="entry ${visit.verdict}" id="${visitId(index, visit)}">` +
    `<div class="lens">${character(visit.id, { verdict: visit.verdict })}</div>` +
    `<div class="told"><h${level + 1} class="name"><bdi>${escapeHtml(oneLine(visit.name))}</bdi></h${level + 1}>` +
    `<p class="line">${sentence(visit.line)}</p>` +
    `<${headline} class="headline">${sentence(visit.headline)}</${headline}>` +
    open.map(one).join('') +
    (others.length > 0
      ? folded(`${others.length} more ${others.length === 1 ? 'finding' : 'findings'}`, others.map(one).join(''))
      : '') +
    view(visit, shown, scene) +
    sendAgain(visit, index, book) +
    '</div></article>'
  );
}

function sendAgain(visit: VisitReport, index: number, { report }: Book): string {
  const page = report.pages[index];
  if (!page || visit.stayedHome) return '';
  const when = visit.findings.length === 0 ? 'Send them once more:' : 'When it is repaired, send them again:';
  return `<p class="send">${when} ${command(commandFor([page], [visit.id], report.options))}</p>`;
}

/** A command to copy. It moves to the next line in one piece, and never breaks inside of "--only". */
export function command(text: string): string {
  const [start = '', option] = text.split(/ (?=--only )/);
  const rest = option === undefined ? '' : ` <span class="whole">${escapeHtml(option)}</span>`;
  return `<code class="run whole">${escapeHtml(start)}${rest}</code>`;
}

/** The whole view of a visitor, unless one of the findings has shown it already. */
function view({ shot, findings }: VisitReport, shown: Set<string>, scene: Scene): string {
  if (!shot || shown.has(shot.file) || !scene.picture(shot)) return '';
  const content = `<figure class="proof one">${picture(shot, scene, 'bad')}</figure>`;
  return findings.length === 0 ? content : folded('What the page looked like', content, 'more look');
}

const folded = (title: string, content: string, kind = 'more'): string =>
  `<details class="${kind}"><summary>${title}</summary>${content}</details>`;

function welcome(visit: VisitReport, index: number, level: Level, book: Book): string {
  const scene = sceneFor(visit, book);
  const notes = sortedFindings(visit);
  const { shot } = visit;
  return (
    `<article class="guest" id="${visitId(index, visit)}"><div class="lens">${character(visit.id, { verdict: visit.verdict })}</div>` +
    `<div class="told"><h${level + 1} class="name"><bdi>${escapeHtml(oneLine(visit.name))}</bdi></h${level + 1}>` +
    `<p class="line">${sentence(visit.line)}</p>` +
    `<p>${sentence(visit.headline)}</p>` +
    (notes.length > 0
      ? `<details><summary>${notes.length} ${notes.length === 1 ? 'thing' : 'things'} worth knowing</summary>${notes
          .map((note) => renderFinding(note, level, false, scene))
          .join('')}</details>`
      : '') +
    (shot && scene.picture(shot)
      ? `<details class="look"><summary>What the page looked like</summary><figure class="proof one">${picture(shot, scene, 'good')}</figure></details>`
      : '') +
    '</div></article>'
  );
}

function sceneFor(visit: VisitReport, book: Book): Scene {
  return {
    id: visit.id,
    name: visit.name,
    verdict: visit.verdict,
    picture: book.picture,
    anchor: book.anchor,
    shown: new Map(),
  };
}

// ---------------------------------------------------------------------------
// One finding
// ---------------------------------------------------------------------------

function renderFinding(finding: Finding, level: Level, titled: boolean, scene: Scene): string {
  const title = titled ? '' : `<h${level + 2}>${sentence(finding.title)}</h${level + 2}>`;
  const { tone, path, word } = SEVERITY[finding.severity];
  const rows = [
    ...(finding.normally ? [row('Normally', sentence(finding.normally))] : []),
    ...finding.facts.map(({ label, value }) =>
      row(escapeHtml(oneLine(label)), `<span dir="auto">${escapeHtml(oneLine(value))}</span>`),
    ),
    ...(finding.targets.length > 0 ? [row('Where', targets(finding.targets))] : []),
  ];
  return (
    `<div class="finding ${finding.severity}">${title}<p class="weight">${label(tone, path, finding.known ? `${word}, already in your baseline` : word)}</p>` +
    finding.exhibits.map((exhibit) => renderExhibit(exhibit, scene)).join('') +
    (rows.length > 0 ? `<dl>${rows.join('')}</dl>` : '') +
    `<div class="fix"><p class="label">How to fix it</p><p>${withCode(finding.fix)}</p>${example(finding)}</div>` +
    `<p class="rule">More about it: <code>npx 12strangers explain ${escapeHtml(oneLine(finding.rule))}</code></p></div>`
  );
}

function example({ example }: Finding): string {
  if (!example) return '';
  const code = (label: string, text: string): string => `<p>${label}</p><pre><code>${escapeHtml(text)}</code></pre>`;
  return `<div class="code">${code('For example, before', example.before)}${code('After', example.after)}</div>`;
}

const row = (label: string, value: string): string => `<div><dt>${label}</dt><dd>${value}</dd></div>`;

function targets(list: readonly TargetRef[]): string {
  const items = list.map(({ role, name, selector, html }) => {
    const called = oneLine(name);
    const who = called === '' ? 'without a name' : `“<bdi>${escapeHtml(withoutQuotes(called))}</bdi>”`;
    const code = [html ?? '', selector].map(oneLine).filter((text) => text !== '');
    return `<li>${escapeHtml(oneLine(role))} ${who}${code.map((text) => `<code>${escapeHtml(text)}</code>`).join('')}</li>`;
  });
  const open = `<ul class="targets">${items.slice(0, OPEN_TARGETS).join('')}</ul>`;
  if (items.length <= OPEN_TARGETS) return open;
  return `${open}<details><summary>${items.length - OPEN_TARGETS} more</summary><ul class="targets">${items.slice(OPEN_TARGETS).join('')}</ul></details>`;
}

/** Advice may hold code between backticks. Everything is escaped, so code is all it can become. */
export function withCode(text: string): string {
  return oneLine(text)
    .split(/`([^`]+)`/)
    .map((part, i) => (i % 2 === 1 ? `<code>${escapeHtml(part)}</code>` : escapeHtml(curly(part))))
    .join('');
}

const capital = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

const sameText = (a: string, b: string): boolean => oneLine(a).toLowerCase() === oneLine(b).toLowerCase();
