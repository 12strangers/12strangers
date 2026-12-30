/** Comparing text between visits. */

import type { Snapshot, TextLine } from './types.ts';

/** The same normalization the in-page kit uses, so both sides can be compared. */
export function norm(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f\u00b7]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });

export function wordsOf(text: string): string[] {
  const words: string[] = [];
  for (const part of segmenter.segment(norm(text))) if (part.isWordLike) words.push(part.segment);
  return words;
}

function bag(lines: TextLine[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const line of lines) for (const word of wordsOf(line.text)) counts.set(word, (counts.get(word) ?? 0) + 1);
  return counts;
}

/** Lines that appear in all of the snapshots. */
export function commonLines(first: Snapshot, ...others: Snapshot[]): TextLine[] {
  const seen = others.map(({ lines }) => new Set(lines.map((line) => norm(line.text))));
  return first.lines.filter((line) => seen.every((texts) => texts.has(norm(line.text))));
}

/** Share of the words in `a` that are also in `b`, from 0 to 1. */
export function overlap(a: TextLine[], b: TextLine[]): number {
  const left = bag(a);
  const right = bag(b);
  let total = 0;
  let kept = 0;
  for (const [word, count] of left) {
    total += count;
    kept += Math.min(count, right.get(word) ?? 0);
  }
  return total === 0 ? 1 : kept / total;
}

export interface Loss {
  /** Share of the expected words that are still there, from 0 to 1. */
  kept: number;
  /** Expected lines that are gone, headings first, then longest. */
  missing: TextLine[];
}

/** Whether most of a text can be read in one place, in the same words. */
export function isShown(text: string, seen: Snapshot): boolean {
  const own = wordsOf(text);
  return (
    own.length > 0 &&
    [...seen.lines.map((line) => line.text), ...seen.glimpsed].some((line) => {
      const theirs = wordsOf(line);
      // One or two words are in many sentences, so they have to stand almost alone.
      if (own.length < 3 && theirs.length > own.length + 2) return false;
      return own.filter((word) => theirs.includes(word)).length / own.length > 0.6;
    })
  );
}

/** The line without its numbers, which are often different a moment later. */
const shapeOf = (text: string): string => norm(text).replace(/\d+(?:[.,:]\d+)*/g, '#');

/**
 * Which of the expected lines a visitor did not get. With `once`, a word stands for one expected word and
 * not for all of them, so a list of names is not the same as every sentence with these names.
 */
export function lossOf(expected: TextLine[], seen: Snapshot, { once = false } = {}): Loss {
  const everything = [...seen.lines.map((line) => line.text), ...seen.glimpsed];
  const exact = new Set(everything.map(norm));
  // Lines that nobody expected. One of them may be an expected line with another number.
  const wanted = new Set(expected.map((line) => norm(line.text)));
  const others = new Map<string, number>();
  for (const shape of everything.filter((text) => !wanted.has(norm(text))).map(shapeOf))
    others.set(shape, (others.get(shape) ?? 0) + 1);
  const words = new Map<string, number>();
  for (const word of everything.flatMap(wordsOf)) words.set(word, once ? (words.get(word) ?? 0) + 1 : Infinity);
  const before = new Map<string, number>();
  const missing: TextLine[] = [];
  let total = 0;
  let kept = 0;
  for (const line of expected) {
    const own = wordsOf(line.text);
    total += own.length;
    const same = exact.has(norm(line.text));
    const similar = others.get(shapeOf(line.text)) ?? 0;
    if (same || similar > 0) {
      if (!same) others.set(shapeOf(line.text), similar - 1);
      kept += own.length;
      continue;
    }
    // A different line break is not a loss. But when a line is gone, its "the" and "and" are gone as well,
    // even if other lines have the same words.
    const spend = (word: string): boolean => {
      const left = words.get(word) ?? 0;
      if (left > 0) words.set(word, left - 1);
      return left > 0;
    };
    // Pages repeat whole lines, for example for a strip that runs in circles. One of them is enough.
    const present = before.get(norm(line.text)) ?? own.filter(spend).length;
    before.set(norm(line.text), present);
    if (own.length > 0 && present / own.length < 0.6) missing.push(line);
    else kept += present;
  }
  missing.sort((a, b) => Number(b.heading) - Number(a.heading) || b.text.length - a.text.length);
  return { kept: total === 0 ? 1 : kept / total, missing };
}

/** These scripts put no spaces between their words, or glue small words to the end of them. */
const SPACELESS = /[\p{sc=Han}\p{sc=Hira}\p{sc=Kana}\p{sc=Hang}\p{sc=Thai}\p{sc=Laoo}\p{sc=Khmr}\p{sc=Mymr}]/u;

/**
 * The source of a regular expression that finds any of these phrases in text that
 * went through `norm`. A phrase has to start where a word starts: no "oops" in "troops".
 * With `whole` it has to end with a word as well: no "cat" in "category".
 */
export function anyOf(phrases: readonly string[], { whole = false } = {}): string {
  return phrases
    .map((phrase) => {
      const text = norm(phrase);
      // People type a straight apostrophe, and good typography makes it a curly one.
      const plain = text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&').replace(/['’]/g, "['’]");
      if (SPACELESS.test(text)) return plain;
      return `(?<![\\p{L}\\p{N}])${plain}${whole ? '(?![\\p{L}\\p{N}])' : ''}`;
    })
    .join('|');
}
