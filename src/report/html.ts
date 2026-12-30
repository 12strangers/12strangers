/**
 * The guest book: the whole report as one HTML file that works anywhere, also from a disk
 * without a network. No scripts. The security policy only lets the embedded pictures, the
 * fonts and this one style block through, so text from a visited page can't do anything even
 * if it ever got past the escaping.
 */

import { createHash } from 'node:crypto';
import type { PageReport, Report, Shot } from '../core/types.ts';
import { HOMEPAGE } from '../project.ts';
import { renderAgent } from './agent.ts';
import { NAME, STATUS } from './brand.ts';
import { character } from './characters.ts';
import { picture, sentence } from './exhibits.ts';
import { type Book, command, renderGroups, renderProblems, status, visitId } from './guestbook.ts';
import { logo } from './logo.ts';
import { renderShareText } from './share.ts';
import { REPORT_STYLE } from './style.ts';
import {
  bigSentence,
  brokenPages,
  commandFor,
  guests,
  landedSentence,
  linkTo,
  nameOf,
  nobodyWasSent,
  pageSentence,
  placeOf,
  smallSentence,
} from './summary.ts';
import { day, duration, escapeAttribute, escapeHtml, oneLine, truncate } from './text.ts';

const styleHash = createHash('sha256').update(REPORT_STYLE, 'utf8').digest('base64');

export const CONTENT_POLICY = `default-src 'none'; img-src data:; font-src data:; style-src 'sha256-${styleHash}'; base-uri 'none'; form-action 'none'`;

/** Renders the report. `readShot` gets the `file` of a picture and returns its bytes. */
export function renderHtml(report: Report, readShot: (file: string) => Buffer | undefined): string {
  const book = openBook(report, readShot);
  const single = report.pages.length === 1 ? report.pages[0] : undefined;
  const title = `${placeOf(report)}: ${bigSentence(report)}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CONTENT_POLICY}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex">
<title>${escapeHtml(oneLine(title))}</title>
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,${Buffer.from(logo()).toString('base64')}">
<style>${REPORT_STYLE}</style>
</head>
<body>
<a class="skip" href="#visitors">Skip to the visitors</a>
${door(report, single)}
<main id="visitors" tabindex="-1">
${renderProblems(report)}
${single ? onePage(single, book) : report.pages.map((page, index) => pageSection(page, index, book)).join('\n')}
${nextSteps(report)}
</main>
${footer(report)}
</body>
</html>
`;
}

function openBook(report: Report, readShot: (file: string) => Buffer | undefined): Book {
  const pictures = new Map<string, string | undefined>();
  let last = 0;
  return {
    report,
    anchor: () => `x${++last}`,
    picture({ file }: Shot) {
      if (!pictures.has(file)) pictures.set(file, dataAddress(readShot(file)));
      return pictures.get(file);
    },
  };
}

/** Only real pictures are embedded. The first bytes decide, not the file name. */
function dataAddress(bytes: Buffer | undefined): string | undefined {
  if (!bytes || bytes.length < 12) return undefined;
  const type =
    bytes.subarray(1, 4).toString('latin1') === 'PNG'
      ? 'png'
      : bytes[0] === 0xff && bytes[1] === 0xd8
        ? 'jpeg'
        : bytes.subarray(8, 12).toString('latin1') === 'WEBP'
          ? 'webp'
          : undefined;
  return type && `data:image/${type};base64,${bytes.toString('base64')}`;
}

// ---------------------------------------------------------------------------
// The opening scene
// ---------------------------------------------------------------------------

function door(report: Report, single: PageReport | undefined): string {
  const big = bigSentence(report);
  const crowd = guests(report);
  const alone = crowd.length < 2;
  const link = single && linkTo(single);
  const place = escapeHtml(placeOf(report));
  const plate = link
    ? `<a class="plate" href="${escapeAttribute(link)}" rel="noreferrer">${place}</a>`
    : `<p class="plate">${place}</p>`;
  const when = day(report.startedAt);
  return (
    `<header class="door" id="door"><div class="sign"><b><span class="by-day">${logo('ink', 26, { silent: true })}</span><span class="at-night">${logo('paper', 26, { silent: true })}</span>${NAME}</b>${when ? `<span>${when}</span>` : ''}</div>` +
    `<div class="door-in${alone ? ' alone' : ''}"><div>${plate}` +
    `<h1${big.length > 26 ? ' class="long"' : ''}>${sentence(big)}</h1>` +
    `<p class="lead">${sentence(lead(report))}</p>${single ? landing(single) : pageList(report)}</div>` +
    `${lenses(report)}</div></header>`
  );
}

/** "It works for you." is the point of the whole tool, so it is only said when it is true. */
function lead(report: Report): string {
  const broken = brokenPages(report);
  if (nobodyWasSent(report)) {
    const problem = oneLine(broken[0]?.normal.problem ?? '');
    return `${problem} So nobody else was sent. Fix this first, then send them again.`.trim();
  }
  const rest = smallSentence(report);
  if (broken.length > 0) return `Not even for a normal visitor, so nobody was sent there. ${rest}`;
  const { strangers, gotIn } = report.totals;
  const them = gotIn < strangers ? '' : strangers === 1 ? 'It works for them too.' : 'It works for all of them too.';
  return `It works for you. ${rest || them}`.trim();
}

function lenses(report: Report): string {
  const crowd = guests(report);
  if (crowd.length === 0) {
    const mood = nobodyWasSent(report) && brokenPages(report).length > 0 ? 'turned-away' : 'unsure';
    return `<div>${character('you', { size: 260, verdict: mood })}</div>`;
  }
  const items = crowd
    .map(({ visit, page }) => {
      const { verdict } = visit;
      return (
        `<li class="${verdict}"><a href="#${visitId(page, visit)}">${character(visit.id, { verdict })}` +
        `<b>${nameAtTheDoor(visit.name)}</b> ${status(verdict)}</a></li>`
      );
    })
    .join('');
  return `<nav class="lenses" aria-label="Visitors"><ul${crowd.length > 15 ? ' class="crowd"' : ''}>${items}</ul></nav>`;
}

/** On a phone there is no room for "The" twelve times. */
function nameAtTheDoor(name: string): string {
  const text = truncate(oneLine(name), 36);
  return text.startsWith('The ') ? `<span class="the">The </span>${escapeHtml(text.slice(4))}` : escapeHtml(text);
}

// ---------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------

function onePage(page: PageReport, book: Book): string {
  return page.normal.ok ? yourself(page, book) + renderGroups(page, 0, 2, book) : firstFix(page, book.report);
}

const firstFix = (page: PageReport, { options }: Report): string =>
  `<p class="send">When it opens again, send them there: ${command(commandFor([page], [], options))}</p>`;

function pageList(report: Report): string {
  const items = report.pages.map(
    (page, index) =>
      `<li><a href="#page-${index + 1}">${escapeHtml(nameOf(page))}</a><span>${sentence(pageSentence(page))}</span></li>`,
  );
  return `<ol class="pages">${items.join('')}</ol>`;
}

function pageSection(page: PageReport, index: number, book: Book): string {
  const link = linkTo(page);
  const address = escapeHtml(nameOf(page));
  const title = truncate(oneLine(page.title), 160);
  const id = `page-${index + 1}`;
  const row = page.visits
    .map(
      (visit) =>
        `<a href="#${visitId(index, visit)}">${character(visit.id, {
          verdict: visit.verdict,
          title: `${oneLine(visit.name)}: ${STATUS[visit.verdict].word}`,
        })}</a>`,
    )
    .join('');
  return (
    `<section class="page" id="${id}" aria-labelledby="${id}-title"><h2 id="${id}-title"><bdi>${title === '' ? address : escapeHtml(title)}</bdi></h2>` +
    `<p class="page-address">${link ? `<a href="${escapeAttribute(link)}" rel="noreferrer">${address}</a>` : address}</p>${landing(page)}` +
    (page.normal.ok
      ? `<p class="page-sum">${sentence(pageSentence(page))}</p>${row ? `<div class="row">${row}</div>` : ''}${yourself(page, book)}${renderGroups(page, index, 3, book)}`
      : `<div class="trouble"><p><strong>${sentence(pageSentence(page))}</strong></p><p>${sentence(page.normal.problem ?? 'The page did not load.')} So nobody else was sent here.</p>${firstFix(page, book.report)}</div>`) +
    '</section>'
  );
}

const landing = (page: PageReport): string => {
  const where = landedSentence(page);
  return where === '' ? '' : `<p class="landed">${sentence(where)}</p>`;
};

/** The normal visitor. Without them no difference would mean anything. */
function yourself(page: PageReport, book: Book): string {
  const { words, tried, shot } = page.normal;
  const controls =
    tried.length === 0
      ? ''
      : ` and finds ${tried.length} ${tried.length === 1 ? 'control' : 'controls'} that do${tried.length === 1 ? 'es' : ''} something`;
  return (
    `<div class="you">${character('you', { size: 56 })}<div><p><strong>You, for comparison.</strong> ` +
    `A normal visitor with a big screen, a fast network and a mouse reads ${escapeHtml(String(words))} ${words === 1 ? 'word' : 'words'} here${controls}. ` +
    'Only what is different for a stranger is reported.</p>' +
    (shot && book.picture(shot)
      ? `<details class="look"><summary>What the page looked like</summary><figure class="proof one">${picture(shot, book, 'good')}</figure></details>`
      : '') +
    '</div></div>'
  );
}

// ---------------------------------------------------------------------------
// Afterwards
// ---------------------------------------------------------------------------

function nextSteps(report: Report): string {
  const share = nobodyWasSent(report)
    ? ''
    : `<section aria-labelledby="share"><h2 id="share">Tell somebody</h2><p>The result in three lines, ready to paste.</p><div class="paste"><pre>${escapeHtml(renderShareText(report))}</pre></div></section>`;
  return (
    `<div class="next"><section aria-labelledby="agent"><h2 id="agent">For your coding agent</h2>` +
    '<p>Everything above as plain text for Codex, Claude Code or another agent: what went wrong, where, how to fix it, and the command to check again.</p>' +
    `<details class="paste"><summary>Show the text</summary><pre>${escapeHtml(renderAgent(report))}</pre></details></section>${share}</div>`
  );
}

function footer(report: Report): string {
  const { version } = report.tool;
  const when = day(report.startedAt);
  return (
    `<footer class="foot"><div class="foot-in"><h2>What this doesn’t prove</h2>` +
    '<p>Twelve strangers are not everybody. Each of them looks at a page for a moment, with one thing different from you. When they all get in, the page can still be hard to use. This is not an accessibility audit, and it does not replace testing with real people.</p>' +
    `<p class="made">Made by <a href="${HOMEPAGE}" rel="noreferrer">${NAME}</a> ${escapeHtml(oneLine(version))}${when ? ` on ${when}` : ''} with ${escapeHtml(oneLine(report.browser))}, in ${duration(report.durationMs)}. Nothing was uploaded.</p></div></footer>`
  );
}
