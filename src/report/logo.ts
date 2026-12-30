/**
 * The mark: a peephole with somebody looking in, the porch light behind them. It is built from
 * a few flat shapes, so it still works at 16 pixels and in a single color.
 */

import { COLOR, NAME } from './brand.ts';
import { WORDMARK } from './glyphs.ts';

/**
 * `light` is for light backgrounds, `dark` for dark ones. `ink` and `paper` are the same two
 * with one color only, for places that can't show more.
 */
export type LogoTone = 'light' | 'dark' | 'ink' | 'paper';

const SHOULDER = '26.688 23.400';
/** Head and shoulders, from the right shoulder over the head to the left one. */
const OUTLINE =
  'C25.788 22.930 24.718 22.570 23.178 22.400C24.178 21.100 25 19.400 25 16.600A9 9 0 0 0 7 16.600C7 19.400 7.822 21.100 8.822 22.400C7.282 22.570 6.212 22.930 5.312 23.400';
/** The person, down to the edge of the lens. */
const PERSON = `M${SHOULDER}${OUTLINE}A13 13 0 0 0 ${SHOULDER}Z`;
/** What is left of the lens: the light around them. */
const LIGHT = `M${SHOULDER}${OUTLINE}A13 13 0 1 1 ${SHOULDER}Z`;
/** The light without the person. It ends behind the shoulders, so no edge of it shows below. */
const GLOW = 'M26.547 23.600A13 13 0 1 0 5.453 23.600Z';
const DISC = 'M0 16A16 16 0 1 0 32 16A16 16 0 1 0 0 16Z';
const EYES = 'M9 16A3 3 0 1 0 15 16A3 3 0 1 0 9 16ZM17 16A3 3 0 1 0 23 16A3 3 0 1 0 17 16Z';

function symbol(tone: LogoTone): string {
  // One color: everything that is not painted is a hole, so any background works.
  if (tone === 'ink') return `<path fill="${COLOR.ink}" fill-rule="evenodd" d="${DISC}${LIGHT}${EYES}"/>`;
  if (tone === 'paper') {
    return `<path fill="${COLOR.white}" fill-rule="evenodd" d="${DISC}${PERSON}${EYES}"/>`;
  }
  const eyes = `<path fill="${COLOR.white}" d="${EYES}"/>`;
  if (tone === 'light') {
    // The ring and the person are the same ink, so only the light is drawn on top of it.
    return `<path fill="${COLOR.ink}" d="${DISC}"/><path fill="${COLOR.porch}" d="${LIGHT}"/>${eyes}`;
  }
  return (
    `<path fill="${COLOR.white}" d="${DISC}"/><path fill="${COLOR.porch}" d="${GLOW}"/>` +
    `<path fill="${COLOR.ink}" d="${PERSON}"/>${eyes}`
  );
}

const NAMED = `role="img" aria-label="${NAME}"><title>${NAME}</title>`;

const open = (viewBox: string, width: number, height: number, end = NAMED): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${width}" height="${height}" ${end}`;

/** The symbol alone. `silent` is for places where the name stands next to it anyway. */
export function logo(tone: LogoTone = 'light', size = 32, options: { silent?: boolean } = {}): string {
  const end = options.silent ? 'aria-hidden="true">' : NAMED;
  return `${open('0 0 32 32', size, size, end)}${symbol(tone)}</svg>`;
}

/** Symbol and name side by side. The letters are shapes, so no font is needed. */
export function wordmark(tone: LogoTone = 'light'): string {
  const letters = 54;
  const left = 78;
  const width = Math.ceil(left + (WORDMARK.width * letters) / 1000) + 2;
  const fill = tone === 'dark' || tone === 'paper' ? COLOR.white : COLOR.ink;
  return (
    `${open(`0 0 ${width} 64`, width, 64)}<g transform="scale(2)">${symbol(tone)}</g>` +
    `<path fill="${fill}" transform="translate(${left} 50.500) scale(${letters / 1000})" d="${WORDMARK.path}"/></svg>`
  );
}
