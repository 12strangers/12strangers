/**
 * The picture for a post: 1200 by 630, the twelve at the door and how many got in. It is a web
 * page, because the browser is there anyway and draws text better than anything we could ship.
 */

import { createHash } from 'node:crypto';
import type { Report, Verdict } from '../core/types.ts';
import { COLOR, FONT, STATUS } from './brand.ts';
import { character } from './characters.ts';
import { logo } from './logo.ts';
import { textWidth } from './outline.ts';
import { FONT_FACES } from './style.ts';
import { bigSentence, brokenPages, guests, type PublicName, publicName } from './summary.ts';
import { curly, escapeHtml, truncate } from './text.ts';

/** More lenses than this would be too small to recognize anybody. */
const MOST = 35;

/** Width of the left half, and of a single visitor's. */
const HALF = 486;
const WIDE = 640;
/** What the sign and the logo leave for the sentence, with air above and below. */
const ROOM = 348;
const SIZES = [112, 100, 88, 74, 60, 48] as const;
/** The heading is a little bolder than our letter table and set tighter: per letter, and the space, in em. */
const TIGHT = 0.01;
const SPACE = 0.235;

const STYLE = `${FONT_FACES}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1200px;height:630px;overflow:hidden}
body{display:grid;grid-template:minmax(0,1fr)/${HALF}px 1fr;column-gap:38px;padding:48px 48px 44px;font:400 26px/1.3 ${FONT.text};color:${COLOR.ink};background:${COLOR.porch} radial-gradient(620px 520px at 73% 46%,#FFE59B,transparent 82%)}
body.alone{grid-template-columns:${WIDE}px 1fr}
.say{display:flex;flex-direction:column;min-width:0}
.plate{align-self:flex-start;max-width:100%;padding:9px 19px 11px;border:4px solid ${COLOR.ink};border-radius:11px;background:${COLOR.ink};color:${COLOR.white};box-shadow:inset 0 0 0 2px ${COLOR.white};font-weight:700;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.plate.small{font-size:21px}
h1{margin:auto 0;font-weight:800;line-height:.95;letter-spacing:-.037em;word-spacing:-.06em;overflow-wrap:break-word;text-wrap:balance}
${SIZES.map((size) => `.s${size}{font-size:${size}px}`).join('\n')}
.sign{display:flex;align-items:center;gap:14px;font-weight:700}
.sign svg{display:block;flex:none}
ul{list-style:none;display:grid;gap:18px;align-content:center;justify-items:center}
.by-1{grid-template-columns:1fr}
.by-2{grid-template-columns:repeat(2,1fr)}
.by-3{grid-template-columns:repeat(3,1fr)}
.by-4{grid-template-columns:repeat(4,1fr)}
.by-5{grid-template-columns:repeat(5,1fr);gap:14px}
.by-7{grid-template-columns:repeat(7,1fr);gap:10px}
li{position:relative;width:100%;max-width:400px}
.by-2 li{max-width:252px}
.rest{align-self:center;text-align:center;font-weight:700}
li>svg{display:block;width:100%;height:auto}
li>.seal{position:absolute;right:-5%;bottom:-2%;width:29%;height:29%}
`.replaceAll('\r', '');

const hash = createHash('sha256').update(STYLE, 'utf8').digest('base64');

export function renderCard(report: Report): string {
  const big = truncate(bigSentence(report), 90);
  const place = sign(publicName(report));
  // Lit lenses next to a page that never opened would look like a success.
  const closed = brokenPages(report).length > 0;
  const crowd = closed ? [] : guests(report);
  const shown = crowd.length > MOST ? crowd.slice(0, MOST - 1) : crowd;
  const lenses =
    crowd.length === 0
      ? `<li>${character('you', { verdict: closed ? 'turned-away' : 'unsure' })}</li>`
      : shown.map(({ visit: { id, verdict } }) => `<li>${character(id, { verdict })}${seal(verdict)}</li>`).join('');
  const rest = crowd.length - shown.length;
  const columns = columnsFor(crowd.length);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; font-src data:; style-src 'sha256-${hash}'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=1200">
<title>${escapeHtml(`${place}: ${big}`)}</title>
<style>${STYLE}</style>
</head>
<body${columns === 1 ? ' class="alone"' : ''}>
<div class="say"><p class="plate${place.length > 30 ? ' small' : ''}">${escapeHtml(place)}</p><h1 class="s${sizeFor(big, columns === 1 ? WIDE : HALF)}">${escapeHtml(curly(big))}</h1><p class="sign">${logo('ink', 44, { silent: true })}<span>npx 12strangers</span></p></div>
<ul class="by-${columns}">${lenses}${rest > 0 ? `<li class="rest">+${rest}</li>` : ''}</ul>
</body>
</html>
`;
}

/** So that the lenses are as large as the room allows. */
function columnsFor(count: number): number {
  if (count < 2) return 1;
  if (count < 5) return count === 3 ? 3 : 2;
  if (count < 7) return 3;
  if (count < 13) return 4;
  return count < 21 ? 5 : 7;
}

/** The end of a host name says whose it is, so a long one loses its beginning. */
function sign({ name, from }: PublicName): string {
  if (from === 'address') return name.length > 36 ? `…${name.slice(-35)}` : name;
  return truncate(from === 'us' ? name.charAt(0).toUpperCase() + name.slice(1) : name, 36);
}

/** The largest letters that leave the sentence some air, measured, because names can be long. */
function sizeFor(text: string, width: number): number {
  return SIZES.find((size) => linesAt(text, size, width) * size * 0.95 <= ROOM) ?? SIZES[SIZES.length - 1] ?? 48;
}

function linesAt(text: string, size: number, width: number): number {
  let lines = 1;
  let used = 0;
  for (const word of text.split(' ')) {
    const own = textWidth(word, size) - word.length * size * TIGHT;
    const next = used === 0 ? own : used + SPACE * size + own;
    if (next <= width) used = next;
    else {
      // A word that is wider than the line is broken by the browser.
      lines += (used === 0 ? 0 : 1) + Math.floor(own / width);
      used = own % width;
    }
  }
  return lines;
}

/** How it went for each of them, for whoever can't tell the light from the dark. */
export function seal(verdict: Verdict): string {
  const { onLight, path } = STATUS[verdict];
  return (
    `<svg class="seal" viewBox="-1.500 -1.500 19 19" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="${onLight}" stroke="${COLOR.ink}" stroke-width="1.600"/>` +
    `<path d="${path}" fill="none" stroke="${COLOR.white}" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/></svg>`
  );
}
