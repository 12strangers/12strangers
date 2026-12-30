/**
 * The look of 12 Strangers in one place: colors, words and icons for every output format.
 *
 * A status is never shown by color alone. Each one has a word and an icon, and the
 * formats that cannot show the icon use the plain mark.
 */

import type { Severity, Totals, Verdict } from '../core/types.ts';

export const COLOR = {
  ink: '#16161D',
  porch: '#FFCC33',
  white: '#FFFFFF',
  fog: '#F4F4F6',
  line: '#DFDFE6',
  /** Behind the lens when nobody turned the light on. */
  night: '#363D54',
  /** Behind the lens when we could not see clearly. */
  mist: '#B7BAC9',
} as const;

export interface StatusStyle {
  /** The exact word shown to people. */
  word: string;
  /** Icon for terminals and text that can show it. */
  icon: string;
  /** Icon for plain ASCII output. */
  mark: string;
  /** Colored dot for the share text. */
  dot: string;
  /** Text color on white. */
  onLight: string;
  /** Text color on ink. */
  onDark: string;
  /** ANSI style. The basic colors, because every terminal theme keeps those readable. */
  ansi: string;
  /** Icon as strokes in a 16 by 16 box. */
  path: string;
}

export const STATUS: Record<Verdict, StatusStyle> = {
  'turned-away': {
    word: 'turned away',
    icon: '✕',
    mark: 'x',
    dot: '🔴',
    onLight: '#C2183A',
    onDark: '#FF7A90',
    ansi: '31',
    path: 'M5 5L11 11M11 5L5 11',
  },
  struggled: {
    word: 'struggled',
    icon: '~',
    mark: '~',
    dot: '🟠',
    onLight: '#B54A00',
    onDark: '#FFA24D',
    ansi: '33',
    path: 'M4.200 9.200C5.400 6.600 7.200 7 8 8S10.600 9.400 11.800 6.800',
  },
  unsure: {
    word: "couldn't tell",
    icon: '?',
    mark: '?',
    dot: '⚪',
    onLight: '#5C5C6E',
    onDark: '#B4B4C4',
    ansi: '2',
    path: 'M5.900 6.200A2.100 2.100 0 1 1 8.700 8.100C8.200 8.400 8 8.700 8 9.200M8 11.600V11.700',
  },
  'got-in': {
    word: 'got in',
    icon: '✓',
    mark: '+',
    dot: '🟢',
    onLight: '#0B7A43',
    onDark: '#4CD38A',
    ansi: '32',
    path: 'M4.400 8.400L7 10.900L11.600 5.500',
  },
};

/** Worst first. The order of every list of visitors. */
export const VERDICT_ORDER: readonly Verdict[] = ['turned-away', 'struggled', 'unsure', 'got-in'];

export interface SeverityStyle {
  /** What it means for the visitor, in words. */
  word: string;
  /** The status it shares its color with. */
  tone: Verdict;
  /** Icon as strokes in a 16 by 16 box. */
  path: string;
}

export const SEVERITY: Record<Severity, SeverityStyle> = {
  blocker: { word: 'Stops them', tone: 'turned-away', path: STATUS['turned-away'].path },
  friction: { word: 'Gets in their way', tone: 'struggled', path: STATUS.struggled.path },
  note: { word: 'Worth knowing', tone: 'unsure', path: 'M8 7.400V11.600M8 4.500V4.600' },
};

/** The twelve, in their order at the door. */
export const TWELVE = [
  'translator',
  'blocker',
  'decliner',
  'tabber',
  'listener',
  'magnifier',
  'old-phone',
  'assistant',
  'firewalled',
  'night-owl',
  'calm-one',
  'real-name',
] as const;

export const FONT = {
  text: "'Atkinson Hyperlegible Next', system-ui, sans-serif",
  mono: "'Atkinson Hyperlegible Mono', ui-monospace, 'Cascadia Mono', Menlo, Consolas, monospace",
} as const;

export const NAME = '12 Strangers';
export const TAGLINE = 'It works for you. We sent 12 strangers.';

export function countOf(totals: Totals, verdict: Verdict): number {
  if (verdict === 'got-in') return totals.gotIn;
  if (verdict === 'struggled') return totals.struggled;
  if (verdict === 'turned-away') return totals.turnedAway;
  return totals.unsure;
}
