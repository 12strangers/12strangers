/** Sends the normal visitors. What they agree on is what everybody else should get as well. */

import { OFF_LIMITS } from '../data/denied.ts';
import { trackerFor } from '../data/trackers.ts';
import { controlsToTry, restlessPlaces } from './ask.ts';
import { arrive, type PageJob, withVisit } from './job.ts';
import { CannotTell, cleanTarget, reasonFor } from './judge.ts';
import { addressOf } from './lock.ts';
import { agree, joinedBy, landedAt, problemWith } from './normal.ts';
import { cleanText } from './redact.ts';
import { inQuotes } from './sentences.ts';
import type { Normal, NormalReport, PlannedStep, Visit } from './types.ts';
import type { OpenVisit } from './visit.ts';
import { walk } from './walk.ts';
import { YOU } from './you.ts';

/**
 * How long each of them watches the page before they press anything. The second one takes longer,
 * so they are out of step. Otherwise a slogan that changes every few seconds would change for both
 * of them right after the same click, and look like its effect.
 */
const WATCH_MS = { you: 800, 'you-again': 2800 };

export interface NormalResult {
  title: string;
  landed?: string;
  report: NormalReport;
  /** Missing when even they had trouble. Then nobody else is sent. */
  yardstick?: Yardstick;
}

export interface Yardstick {
  normal: Normal;
  /** Controls to try, in page order, including the ones that turned out to be unreliable. */
  order: PlannedStep[];
  restless: string[];
  usual: ReadonlySet<string> | undefined;
  usualFirstText: number | undefined;
}

export async function sendNormalVisitors(job: PageJob): Promise<NormalResult> {
  const { settings } = job;
  const restless = new Set<string>();
  const measured = new Map<string, unknown[]>();
  const planned = Promise.withResolvers<PlannedStep[]>();
  planned.promise.catch(() => undefined);
  const opened = Promise.withResolvers<void>();

  const visitors: OpenVisit[] = [];
  const send = async (
    label: keyof typeof WATCH_MS,
    plan: (visit: OpenVisit) => Promise<PlannedStep[]>,
    photographAll: boolean,
  ) =>
    withVisit(job, YOU, [], label, async (visit) => {
      visitors.push(visit);
      await arrive(visit, settings.consent, opened.resolve);
      const problem = problemWith(visit);
      if (problem) throw new NotNormal(problem, visit);
      for (const path of await restlessPlaces(visit.page, WATCH_MS[label])) restless.add(path);
      for (const who of job.strangers) {
        const value = await measureFor(who.measure, visit);
        if (value !== undefined) measured.set(who.id, [...(measured.get(who.id) ?? []), value]);
      }
      await visit.handsOff(true);
      const steps = await plan(visit);
      await visit.ignoreMoving(restless);
      visit.trace(`planned ${steps.length} steps`);
      await walk(visit, steps, { expected: new Map(), photographAll });
      visit.trace('tried the controls');
      visit.departure = await visit.snapshot();
      return visit;
    });

  let failed = false;
  const first = send(
    'you',
    async (visit) => {
      const steps = await makePlan(visit, settings.maxSteps);
      planned.resolve(steps);
      return steps;
    },
    true,
  )
    .catch((error) => {
      failed = true;
      planned.reject(error);
      throw error;
    })
    .finally(opened.resolve);
  // The second one comes a moment later and uses the files that the first one brought.
  // Where the first one could not get in, there is nothing to compare and no reason to wait again.
  const second = opened.promise
    .then<unknown>(() => (failed ? planned.promise : job.files.ready()))
    .then(() => send('you-again', () => planned.promise, false));

  try {
    const [a, b] = await Promise.all([first, second]);
    const normal: Normal = { ...agree(a, b), measured };
    const texts = [a, b].map(({ log }) => log.firstTextAt ?? Number.POSITIVE_INFINITY);
    const usualFirstText = Math.max(...texts);
    return {
      title: a.arrival.title,
      ...whereTo(job.url, a),
      report: {
        ok: true,
        ...(a.status === undefined ? {} : { status: a.status }),
        words: a.arrival.words,
        tried: normal.steps.map((s) => cleanTarget(s.step.target)),
        ...(a.shot ? { shot: a.shot } : {}),
      },
      yardstick: {
        normal,
        order: a.steps
          .filter(
            (s) => s.outcome === 'done' && b.steps.some((o) => o.step.index === s.step.index && o.outcome === 'done'),
          )
          .map((s) => s.step),
        restless: [...restless],
        usual: ownWrites(a, b),
        usualFirstText: Number.isFinite(usualFirstText) ? usualFirstText : undefined,
      },
    };
  } catch (error) {
    await Promise.allSettled([first, second]);
    const visit = error instanceof NotNormal ? error.visit : undefined;
    return {
      title: visit?.arrival.title ?? '',
      ...(visit ? whereTo(job.url, visit) : {}),
      report: {
        ok: false,
        problem: explain(error, visitors),
        ...(visit?.status === undefined ? {} : { status: visit.status }),
        words: visit?.arrival.words ?? 0,
        tried: [],
        ...(visit?.shot ? { shot: visit.shot } : {}),
      },
    };
  }
}

/**
 * Two more, who only look. Two people can see the same by chance, for example the
 * same suggestions or the same half of an experiment. Four hardly ever do.
 */
export async function sendTwoMore(job: PageJob, normal: Normal): Promise<Normal> {
  const { shotsDir: _, ...settings } = job.settings;
  const look = (label: string) =>
    withVisit({ ...job, settings }, YOU, [], label, async (visit) => {
      await arrive(visit, settings.consent);
      return problemWith(visit) ? undefined : visit.arrival;
    }).catch(() => undefined);
  const seen = await Promise.all(['you-3', 'you-4'].map(look));
  return joinedBy(
    normal,
    seen.filter((snapshot) => snapshot !== undefined),
  );
}

/** One stranger who cannot measure must not take the others down. */
async function measureFor(measure: PageJob['strangers'][number]['measure'], visit: OpenVisit): Promise<unknown> {
  try {
    return await measure?.(visit);
  } catch {
    return undefined;
  }
}

const whereTo = (asked: URL, visit: Visit): { landed?: string } => {
  const landed = landedAt(asked, visit.arrival.url);
  return landed === undefined ? {} : { landed };
};

function explain(error: unknown, visitors: OpenVisit[]): string {
  if (error instanceof NotNormal) return error.message;
  const reason = reasonFor(error, undefined);
  if (error instanceof CannotTell) return reason.charAt(0).toUpperCase() + reason.slice(1);
  const pressed = visitors.find((visit) => visit.pressing !== undefined)?.pressing;
  return pressed === undefined
    ? `A normal visitor could not open the page: ${reason}`
    : `A normal visitor pressed ${inQuotes(cleanText(pressed, 80))}, and then ${reason}`;
}

/** What the page sends without being touched, unless it varies or a control sends something to the same place. */
function ownWrites(...visits: OpenVisit[]): ReadonlySet<string> | undefined {
  // A page does not need its trackers to load, and those say something else every time.
  const matters = (what: string): boolean => {
    const target = URL.parse(addressOf(what).replace(/^\S+ /, ''));
    return !target || !trackerFor(target);
  };
  const [first = [], ...others] = visits.map(({ writes }) => [...writes.sent].filter(matters));
  const usual = new Set(first);
  if (others.some((sent) => sent.length !== usual.size || sent.some((what) => !usual.has(what)))) return undefined;
  const places = new Set(first.map(addressOf));
  const unclear = visits.some(({ writes }) => [...writes.held].some((what) => places.has(addressOf(what))));
  return unclear ? undefined : usual;
}

class NotNormal extends Error {
  readonly visit: Visit;
  constructor(message: string, visit: Visit) {
    super(message);
    this.visit = visit;
  }
}

async function makePlan(visit: OpenVisit, max: number): Promise<PlannedStep[]> {
  if (max <= 0) return [];
  return controlsToTry(visit.page, {
    max,
    offLimits: OFF_LIMITS,
    avoid: visit.banner?.main ? [visit.banner.root] : [],
  });
}
