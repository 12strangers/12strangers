/** Text as shapes, and how wide text is, for the places where no font can be relied on. */

import { GLYPHS } from './glyphs.ts';

const FALLBACK_ADVANCE = 620;

/** Width of bold text in pixels. Letters outside our table are estimated, wide ones as a full em. */
export function textWidth(text: string, size: number): number {
  let units = 0;
  for (const letter of text) {
    const known = GLYPHS[letter];
    if (known) units += known[0];
    else units += (letter.codePointAt(0) ?? 0) >= 0x1100 ? 1000 : FALLBACK_ADVANCE;
  }
  return (units * size) / 1000;
}

/** Bold text as one path. `x` is the left edge, `y` the baseline. Unknown letters are skipped. */
export function outlineText(text: string, x: number, y: number, size: number, fill: string): string {
  const scale = size / 1000;
  let pen = 0;
  let shapes = '';
  for (const letter of text) {
    const glyph = GLYPHS[letter];
    if (!glyph) continue;
    const [advance, path] = glyph;
    if (path !== '') shapes += `<path transform="translate(${pen})" d="${path}"/>`;
    pen += advance;
  }
  return `<g fill="${fill}" transform="translate(${round(x)} ${round(y)}) scale(${round(scale)})">${shapes}</g>`;
}

const round = (value: number): number => Math.round(value * 10000) / 10000;
