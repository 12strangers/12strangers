/**
 * Small stand-ins for the unit tests: what the engine normally gets from a
 * browser, a terminal that listens in, and folders that are thrown away again.
 */

import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Io } from '../../src/cli/io.ts';
import { agree } from '../../src/core/normal.ts';
import type {
  Effect,
  Finding,
  Fingerprint,
  Normal,
  PageReport,
  Report,
  RequestRecord,
  Severity,
  Shot,
  Snapshot,
  StepResult,
  StrangerDefinition,
  TargetRef,
  TextLine,
  Verdict,
  Visit,
  VisitReport,
} from '../../src/core/types.ts';
import { wordsOf } from '../../src/core/words.ts';

/** More than twenty words, which is what the engine needs before it compares two pages. */
export const BAKERY = [
  '# Hearth and Crumb',
  'We bake sourdough bread every morning before the city wakes up.',
  '# Opening hours',
  'Monday to Saturday from seven until two, or until the shelves are empty.',
  'Order before noon and collect your loaf the next day.',
];

/** Lines of a page. A text that starts with `# ` is a heading. */
export function linesOf(texts: readonly string[]): TextLine[] {
  return texts.map((text, i) => ({
    text: text.replace(/^# /, ''),
    at: `main > :nth-child(${i + 1})`,
    heading: text.startsWith('# '),
  }));
}

export function snapshotOf(texts: readonly string[], rest: Partial<Snapshot> = {}): Snapshot {
  const lines = linesOf(texts);
  return {
    url: 'https://bakery.example/',
    title: 'Hearth and Crumb',
    lang: 'en',
    lines,
    words: lines.reduce((sum, line) => sum + wordsOf(line.text).length, 0),
    media: 0,
    glimpsed: [],
    ...rest,
  };
}

export const shotOf = (file: string): Shot => ({ file: `shots/${file}.jpg`, width: 1280, height: 800, alt: file });

export const targetOf = (name: string, rest: Partial<TargetRef> = {}): TargetRef => ({
  selector: `#${name.toLowerCase().replace(/[^a-z\d]+/g, '-')}`,
  role: 'button',
  name,
  ...rest,
});

export const effectOf = (rest: Partial<Effect> = {}): Effect => ({
  kinds: [],
  added: [],
  removed: [],
  focusMoved: false,
  announced: false,
  ...rest,
});

/** A control that opened something, unless the test says otherwise. */
export function stepOf(index: number, name: string, rest: Partial<StepResult> = {}): StepResult {
  return {
    step: { index, target: targetOf(name), tag: 'button', semantic: true, focusable: true, occurrence: 0 },
    outcome: 'done',
    effect: effectOf({ kinds: ['text'], added: [`${name} is open now`], afterMs: 40 }),
    errors: [],
    words: 100,
    missedText: [],
    staleText: [],
    ...rest,
  };
}

export const requestOf = (url: string, rest: Partial<RequestRecord> = {}): RequestRecord => ({
  url,
  host: new URL(url).hostname,
  type: 'script',
  method: 'GET',
  at: 100,
  status: 200,
  ...rest,
});

export const SOMEBODY: StrangerDefinition = {
  id: 'somebody',
  name: 'Somebody',
  line: 'They only exist in the tests.',
  why: 'Because the tests need them.',
  welcome: 'Everything worked.',
};

/** Fails with a clear message when a test needs a browser after all. */
function outOfReach<T extends object>(name: string, known: Partial<T> = {}): T {
  return new Proxy(known as T, {
    get(target, key) {
      if (Reflect.has(target, key)) return Reflect.get(target, key);
      if (typeof key === 'symbol' || key === 'then') return undefined;
      throw new Error(`This test has no browser, but something asked for ${name}.${key}.`);
    },
  });
}

export interface VisitParts extends Partial<Omit<Visit, 'url' | 'log' | 'arrival' | 'page' | 'context' | 'options'>> {
  url?: string;
  /** What was on the page on arrival. */
  text?: readonly string[];
  arrival?: Partial<Snapshot>;
  errors?: string[];
  consoleErrors?: string[];
  requests?: RequestRecord[];
  page?: Partial<Visit['page']>;
  context?: Partial<Visit['context']>;
  options?: Partial<Visit['options']>;
}

export function visitOf(parts: VisitParts = {}): Visit {
  const { url, text = BAKERY, arrival, errors, consoleErrors, requests, page, context, options, ...rest } = parts;
  const first = snapshotOf(text, arrival);
  return {
    who: SOMEBODY,
    userAgent: 'Mozilla/5.0 (Test) 12strangers',
    plan: [],
    status: 200,
    arrival: first,
    departure: first,
    steps: [],
    notes: {},
    skip: new Set(rest.who?.skipCommon),
    pending: [],
    cdp: () => Promise.reject(new Error('This test has no browser.')),
    snapshot: async () => first,
    takeShot: async (name, alt, marks) => ({ ...shotOf(name), alt, ...(marks ? { marks } : {}) }),
    handsOff: async () => undefined,
    firstTextForYou: async () => undefined,
    reload: async () => undefined,
    timeLeft: () => 60_000,
    ...rest,
    url: new URL(url ?? 'https://bakery.example/'),
    page: outOfReach<Visit['page']>('page', page),
    context: outOfReach<Visit['context']>('context', context),
    log: { errors: errors ?? [], consoleErrors: consoleErrors ?? [], requests: requests ?? [] },
    options: { timeoutMs: 90_000, maxSteps: 8, consent: 'accept', allowWrites: false, headers: {}, ...options },
  };
}

/** Two normal visitors who saw the same, unless the second one is given as well. */
export function normalOf(first: VisitParts = {}, second: VisitParts = first): Normal {
  return agree(visitOf(first), visitOf(second));
}

/** Fingerprints with these ids, the way a finding has them. */
export const printsOf = (...ids: string[]): Fingerprint[] => ids.map((id) => ({ id, about: '' }));

export const findingOf = (rest: Partial<Finding> = {}): Finding => ({
  rule: 'dead-control',
  severity: 'friction',
  title: 'They pressed "Order" twice and nothing happened.',
  facts: [],
  targets: [],
  exhibits: [],
  fix: 'Guard the optional part.',
  fingerprints: printsOf('0123456789ab'),
  ...rest,
});

const SEVERITY: Partial<Record<Verdict, Severity>> = { 'turned-away': 'blocker', struggled: 'friction' };

/** A visit as the report has it. Comes with a finding that fits the verdict. */
export function visitReportOf(id: string, verdict: Verdict = 'got-in', rest: Partial<VisitReport> = {}): VisitReport {
  const severity = SEVERITY[verdict];
  return {
    id,
    name: `The ${id}`,
    line: 'They only exist in the tests.',
    verdict,
    headline: verdict === 'got-in' ? 'Everything worked.' : 'Something went wrong.',
    findings: severity ? [findingOf({ severity, fingerprints: printsOf(`${id}-0`) })] : [],
    durationMs: 1000,
    ...rest,
  };
}

export const pageReportOf = (visits: VisitReport[], rest: Partial<PageReport> = {}): PageReport => ({
  url: 'https://bakery.example/',
  title: 'Hearth and Crumb',
  normal: { ok: true, status: 200, words: 120, tried: [] },
  visits,
  ...rest,
});

export function reportOf(pages: PageReport[], rest: Partial<Report> = {}): Report {
  const all = pages.flatMap((page) => page.visits);
  const count = (verdict: Verdict): number => all.filter((visit) => visit.verdict === verdict).length;
  return {
    schemaVersion: 1,
    tool: { name: '12strangers', version: '0.0.0' },
    startedAt: '2026-01-02T03:04:05.000Z',
    durationMs: 12_000,
    browser: 'Chrome/150.0.0.0',
    pages,
    totals: {
      strangers: new Set(all.map((visit) => visit.id)).size,
      gotIn: count('got-in'),
      struggled: count('struggled'),
      turnedAway: count('turned-away'),
      unsure: count('unsure'),
    },
    ...rest,
  };
}

export interface Listener extends Io {
  /** Everything that was written to stdout and stderr so far. */
  readonly said: { out: string; err: string };
}

/** A terminal that remembers what was said. */
export function listenIn(rest: Partial<Io> = {}): Listener {
  const said = { out: '', err: '' };
  return {
    out: (text) => {
      said.out += text;
    },
    err: (text) => {
      said.err += text;
    },
    live: false,
    color: false,
    unicode: true,
    width: 80,
    ...rest,
    said,
  };
}

const scratch = fileURLToPath(new URL('../.tmp/', import.meta.url));

/** A new, empty folder inside the repository. Remove it with `sweep`. */
export function emptyFolder(name: string): string {
  mkdirSync(scratch, { recursive: true });
  return mkdtempSync(join(scratch, `${name}-`));
}

export const sweep = (folder: string): void => rmSync(folder, { recursive: true, force: true, maxRetries: 5 });

/** Milliseconds that a piece of work takes. */
export function timeOf(work: () => unknown): number {
  const from = performance.now();
  work();
  return performance.now() - from;
}
