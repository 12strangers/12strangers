/**
 * The proof in the guest book: pictures side by side, what a screen reader said, the raw text,
 * and where the Tab key went.
 *
 * Marks and stops are drawn over a picture with percentages, so they stay in place and keep
 * their size at every width. They only repeat what the text next to them says.
 */

import type { Exhibit, FocusStop, HeardLine, Mark, Shot, Verdict } from '../core/types.ts';
import { COLOR, STATUS } from './brand.ts';
import { character } from './characters.ts';
import { textWidth } from './outline.ts';
import { curly, escapeAttribute, escapeHtml, manyLines, oneLine, truncate } from './text.ts';

/** Who the proof is about, and how to get at pictures and fresh ids. */
export interface Scene {
  id: string;
  name: string;
  verdict: Verdict;
  /** The picture as a data address, or undefined when there is none. */
  picture(shot: Shot): string | undefined;
  /** An id that is not used anywhere else in the document. */
  anchor(): string;
  /** What was already shown for this visitor, and where. */
  shown: Map<string, string>;
}

/** Text longer than this is folded. */
const LONG_TEXT = 900;
/** More stops than this are folded, because the picture already shows them. */
const MANY_STOPS = 12;

/** The proof. Two findings can have the same one, and then the second only points to it. */
export function renderExhibit(exhibit: Exhibit, scene: Scene): string {
  const key = JSON.stringify(exhibit);
  const before = scene.shown.get(key);
  if (before) return `<p class="again"><a href="#${before}">Shown above: ${sentence(exhibit.caption)}</a></p>`;
  const id = scene.anchor();
  scene.shown.set(key, id);
  switch (exhibit.kind) {
    case 'compare':
      return compare(exhibit.caption, exhibit.you, exhibit.them, scene, id);
    case 'shot':
      return figure('one', caption(exhibit.caption) + picture(exhibit.shot, scene, 'bad', exhibit.caption), id);
    case 'heard':
      return heard(exhibit.caption, exhibit.lines, scene, id);
    case 'text':
      return rawText(exhibit.caption, exhibit.text, id);
    case 'path':
      return path(exhibit.caption, exhibit.shot, exhibit.stops, scene, id);
  }
}

/** The files an exhibit shows, to know what the reader has already seen. */
export function filesIn(exhibit: Exhibit): string[] {
  if (exhibit.kind === 'compare') return [exhibit.you.file, exhibit.them.file];
  if (exhibit.kind === 'shot' || exhibit.kind === 'path') return [exhibit.shot.file];
  return [];
}

const figure = (kind: string, content: string, id: string): string =>
  `<figure class="proof ${kind}" id="${id}">${content}</figure>`;

/** A sentence of ours that can hold page text, set like in a book. */
export const sentence = (text: string): string => escapeHtml(curly(oneLine(text)));

const caption = (text: string): string => (text === '' ? '' : `<figcaption>${sentence(text)}</figcaption>`);

/** Taller than wide, like a phone. */
const isTall = (shot: Shot): boolean => shot.height > shot.width * 1.05;

// ---------------------------------------------------------------------------
// Pictures
// ---------------------------------------------------------------------------

function compare(text: string, you: Shot, them: Shot, scene: Scene, id: string): string {
  const side = (who: string, icon: string, shot: Shot, tone: Tone): string =>
    `<div class="side${isTall(shot) ? ' tall' : ''}"><p class="who">${icon}<span>${who}</span></p>${picture(shot, scene, tone, text)}</div>`;
  const wide = !isTall(you) && isTall(them) ? ' phone' : '';
  return figure(
    `pair${wide}`,
    `${caption(text)}<div class="sides" id="${id}s">` +
      side('You saw', character('you', { size: 32 }), you, 'good') +
      side(
        `${escapeHtml(oneLine(scene.name))} saw`,
        character(scene.id, { size: 32, verdict: scene.verdict }),
        them,
        'bad',
      ) +
      '</div>' +
      `<p class="zoom"><a class="larger" href="#${id}">Larger pictures</a><a class="smaller" href="#${id}s">Side by side</a></p>`,
    id,
  );
}

/** Good marks what a normal visitor gets, bad marks what went wrong. */
type Tone = 'good' | 'bad';

/** `said` is the caption. A mark does not repeat it, because a tag always covers something. */
export function picture(shot: Shot, scene: Pick<Scene, 'picture'>, tone: Tone, said = '', over = ''): string {
  const source = scene.picture(shot);
  const alt = oneLine(shot.alt);
  const marks = shot.marks ?? [];
  if (!source) {
    return `<p class="missing">There is no picture here. It would show this: ${escapeHtml(alt)}</p>`;
  }
  const labels = marks.map((mark) => oneLine(mark.label ?? '')).filter((label) => label !== '');
  const described = labels.length > 0 ? `${alt} Marked: ${labels.join(', ')}.` : alt;
  const layer = marks.map((mark) => drawMark(mark, tone, said)).join('') + over;
  return (
    `<div class="frame"><img src="${source}" width="${size(shot.width)}" height="${size(shot.height)}" alt="${escapeAttribute(described)}">` +
    (layer ? `<svg class="over" width="100%" height="100%" aria-hidden="true">${layer}</svg>` : '') +
    '</div>'
  );
}

const size = (value: number): number => (Number.isFinite(value) && value > 0 ? Math.round(value) : 1);

const within = (value: number): number => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);

const percent = (value: number): string => `${Math.round(value * 10000) / 100}%`;

const TONE: Record<Tone, string> = {
  good: STATUS['got-in'].onLight,
  bad: STATUS['turned-away'].onLight,
};

const LABEL_SIZE = 14;
const LABEL_HEIGHT = 25;
/** The narrowest picture there is, on a screen of 320 pixels. A tag has to fit even there. */
const NARROWEST = 278;

/** A frame around the spot, white outside so it shows on every page. The label is a small tag. */
function drawMark(mark: Mark, tone: Tone, said: string): string {
  const x = within(mark.x);
  const y = within(mark.y);
  const w = Math.min(within(mark.w), 1 - x);
  const h = Math.min(within(mark.h), 1 - y);
  const color = TONE[tone];
  const rect = (stroke: string, width: number): string =>
    `<rect width="100%" height="100%" rx="6" fill="none" stroke="${stroke}" stroke-width="${width}"/>`;
  const frame = `<svg class="mark" x="${percent(x)}" y="${percent(y)}" width="${percent(w)}" height="${percent(h)}" overflow="visible">${rect(COLOR.white, 6)}${rect(color, 3)}</svg>`;
  const label = truncate(oneLine(mark.label ?? ''), 32);
  if (label === '' || oneLine(said).includes(oneLine(mark.label ?? ''))) return frame;
  const width = Math.min(NARROWEST, Math.round(textWidth(label, LABEL_SIZE)) + 18);
  // Below the right corner, because what is above and what starts at the left is usually the
  // text people need to understand the spot. The other corner or the middle, when it would not fit.
  const fits = (share: number): boolean => share * NARROWEST >= width - 5;
  const [at, left] = fits(x + w) ? [x + w, 5 - width] : fits(1 - x) ? [x, -5] : [0.5, -width / 2];
  const below = y + h < 0.93;
  const top = below ? 11 : -LABEL_HEIGHT - 11;
  return (
    `${frame}<svg x="${percent(at)}" y="${percent(below ? y + h : y)}" overflow="visible">` +
    `<rect x="${left}" y="${top}" width="${width}" height="${LABEL_HEIGHT}" rx="5" fill="${color}" stroke="${COLOR.white}" stroke-width="1.500"/>` +
    `<text x="${left + width / 2}" y="${top + 17.5}" text-anchor="middle" fill="${COLOR.white}">${escapeHtml(label)}</text></svg>`
  );
}

// ---------------------------------------------------------------------------
// The way of the Tab key
// ---------------------------------------------------------------------------

/** Numbered dots in the order of the Tab key, with a line from each one to the next. */
export function drawStops(stops: readonly FocusStop[]): string {
  const seen = stops.filter(({ x, y }) => x >= 0 && x <= 1 && y >= 0 && y <= 1);
  const lines = seen
    .slice(1)
    .map((to, i) => {
      const from = seen[i];
      if (!from) return '';
      return `<line x1="${percent(from.x)}" y1="${percent(from.y)}" x2="${percent(to.x)}" y2="${percent(to.y)}"/>`;
    })
    .join('');
  const dots = seen
    .map(({ n, x, y, bad }) => {
      const [fill, ink] = bad ? [TONE.bad, COLOR.white] : [COLOR.white, COLOR.ink];
      return (
        `<svg x="${percent(x)}" y="${percent(y)}" overflow="visible"><circle r="13" fill="${fill}" stroke="${bad ? COLOR.white : COLOR.ink}" stroke-width="2.500"/>` +
        `<text y="5" text-anchor="middle" fill="${ink}">${size(n)}</text></svg>`
      );
    })
    .join('');
  return (
    `<g stroke="${COLOR.white}" stroke-width="7" stroke-linecap="round">${lines}</g>` +
    `<g stroke="${COLOR.ink}" stroke-width="3" stroke-linecap="round">${lines}</g>${dots}`
  );
}

function path(text: string, shot: Shot, all: readonly FocusStop[], scene: Scene, id: string): string {
  // Marking every single stop would mark none. What is wrong with all of them is in the title.
  const stops = all.every(({ bad }) => bad) ? all.map((stop) => ({ ...stop, bad: false })) : all;
  const list = `<ol class="stops">${stops
    .map(
      ({ n, name, bad }) =>
        `<li value="${size(n)}"${bad ? ' class="bad"' : ''}><span dir="auto">${escapeHtml(oneLine(name) || 'no name')}</span>${bad ? '<b>problem</b>' : ''}</li>`,
    )
    .join('')}</ol>`;
  return figure(
    'route',
    caption(text) +
      picture(shot, scene, 'bad', text, drawStops(stops)) +
      (stops.length > MANY_STOPS
        ? `<details><summary>All ${stops.length} stops in words</summary>${list}</details>`
        : list),
    id,
  );
}

// ---------------------------------------------------------------------------
// Heard and read
// ---------------------------------------------------------------------------

function heard(text: string, lines: readonly HeardLine[], scene: Scene, id: string): string {
  const items = lines
    .map(({ role, text: said, bad }) => {
      const words = oneLine(said);
      const spoken = words === '' ? '' : `<span class="said" dir="auto">${escapeHtml(words)}</span>`;
      const flag = bad ? `<b>${words === '' ? 'no name' : 'problem'}</b>` : words === '' ? '<i>no name</i>' : '';
      return `<li${bad ? ' class="bad"' : ''}><span class="role">${escapeHtml(oneLine(role))} </span><span>${spoken}${flag}</span></li>`;
    })
    .join('');
  return figure(
    'heard',
    `${caption(text)}<div class="speech">${character(scene.id, { size: 48, verdict: scene.verdict })}<ol>${items}</ol></div>`,
    id,
  );
}

function rawText(text: string, raw: string, id: string): string {
  const body = manyLines(raw);
  if (body === '') return figure('raw', `${caption(text)}<p class="missing">Not a single word.</p>`, id);
  const start = truncate(body, LONG_TEXT);
  const rest =
    start === body
      ? ''
      : `<details><summary>All of the text</summary><pre dir="auto">${escapeHtml(body)}</pre></details>`;
  return figure('raw', `${caption(text)}<pre dir="auto">${escapeHtml(start)}</pre>${rest}`, id);
}
