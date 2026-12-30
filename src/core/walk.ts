/** Trying the controls of a page and writing down what each one does. */

import type { Request } from 'playwright-core';
import { CLOSE } from '../data/close.ts';
import type { Located, WatchResult } from '../page/kit.ts';
import { hasChanged, locate, look, stopWatch, watch } from './ask.ts';
import { isPartOfThePage, type Outside } from './background.ts';
import { isErrorMessage } from './error-text.ts';
import { cleanText } from './redact.ts';
import { inQuotes } from './sentences.ts';
import type { Effect, EffectKind, Mark, PlannedStep, Snapshot, StepResult, Visit } from './types.ts';
import { type OpenVisit, sleep } from './visit.ts';
import { isShown, norm, wordsOf } from './words.ts';

const NOTHING: Effect = { kinds: [], added: [], removed: [], focusMoved: false, announced: false };
/** How long a control may take to load the next part of an app. */
const LOADING_MS = 8000;
/** Time that belongs to the checks after the walk. */
const RESERVE_MS = 8000;

export interface WalkOptions {
  /** What the normal visitors saw, by step index. Empty for the first normal visitor. */
  expected: Map<number, StepResult>;
  /** Photograph every step that did something, so it can be shown next to a stranger's view. */
  photographAll: boolean;
}

/** Did the control do anything a person would notice? */
export function didSomething(effect: Effect): boolean {
  return effect.kinds.length > 0;
}

/**
 * Text that nobody could expect after this step: not on the page before, and not what a normal
 * visitor gets. What is left of a page that broke has nothing new to say, except that it broke.
 */
export function newText({ effect }: StepResult, usual: StepResult | undefined, arrival: Snapshot): string[] {
  const known = new Set(usual?.effect.added.map(norm));
  return effect.added.filter((text) => !known.has(norm(text)) && !isShown(text, arrival));
}

/** "Joining…" is not the end of the story. */
const isProgress = (text: string): boolean => /(…|\.{3})$/.test(text.trim()) && wordsOf(text).length <= 4;

/**
 * Did this visitor get further than the normal ones? They bring the files for everybody and wait
 * for each of them, so the next screen may come a moment too late for them.
 */
export function gotFurther(step: StepResult, usual: StepResult | undefined, arrival: Snapshot): boolean {
  return usual?.isUnfinished === true && newText(step, usual, arrival).some((text) => !isErrorMessage(text));
}

/** Tries every step in order. Stops early when the page is gone, or when time runs out. Then it returns false. */
export async function walk(visit: OpenVisit, steps: PlannedStep[], options: WalkOptions): Promise<boolean> {
  visit.unasked = new Set(visit.log.errors);
  for (const step of steps) {
    if (visit.timeLeft() < RESERVE_MS) return false;
    const expected = options.expected.get(step.index);
    // Stays there when the page never answers again.
    visit.pressing = step.target.name;
    const result = await tryStep(visit, step, expected, options.photographAll);
    visit.steps.push(result);
    visit.trace(
      `pressed ${inQuotes(cleanText(step.target.name, 30))}: ${result.outcome}, ${result.effect.kinds.join(' ') || 'nothing'}`,
    );
    const isGone = lostThePage(visit, result);
    // Where the page broke, there is nothing left to press. A start button that leads to another screen is fine.
    const isOver = isGone && expected && !lostThePage(visit, expected) && !gotFurther(result, expected, visit.arrival);
    if (!isGone) await tidyUp(visit);
    else if (!isOver) await visit.reload();
    delete visit.pressing;
    if (isOver) return true;
  }
  return true;
}

/** Compared with the arrival, because a long list that opens and closes again takes text away as well. */
const lostThePage = ({ arrival }: Visit, { words, isEmpty }: Pick<StepResult, 'words' | 'isEmpty'>): boolean =>
  arrival.words >= 20 ? words < arrival.words * 0.2 : arrival.words > 0 && isEmpty === true;

async function tryStep(
  visit: OpenVisit,
  step: PlannedStep,
  expected: StepResult | undefined,
  photograph: boolean,
): Promise<StepResult> {
  const errorsBefore = visit.log.errors.length;
  const done = (outcome: StepResult['outcome'], more: Partial<StepResult> = {}): StepResult => ({
    step,
    outcome,
    effect: NOTHING,
    errors: [...new Set(visit.log.errors.slice(errorsBefore))],
    words: visit.arrival.words,
    missedText: [],
    staleText: [],
    ...more,
  });

  let at = await locate(visit.page, step);
  if (at.found && at.covered) {
    await visit.page.keyboard.press('Escape');
    await sleep(300);
    at = await locate(visit.page, step);
  }
  if (!at.found) return done('missing');
  const mark = markOf(at, step);
  if (at.covered) {
    const name = inQuotes(step.target.name);
    const title = at.isOutside ? `${name} is outside of the screen` : `Something covers ${name}`;
    const shot = expected ? await visit.takeShot(`covered-${step.index}`, title, mark ? [mark] : []) : undefined;
    return done('covered', {
      ...(at.coveredBy ? { coveredBy: at.coveredBy } : {}),
      ...(at.isOutside ? { isOutside: true } : {}),
      ...(mark ? { mark } : {}),
      ...(shot ? { shot } : {}),
    });
  }

  let result = await pressAndWatch(visit, step, at, expected);
  if (expected && !didSomething(result.effect)) {
    // Give it a second chance before blaming the page.
    await sleep(700);
    const again = await locate(visit.page, step);
    if (again.found && !again.covered) result = await pressAndWatch(visit, step, again, expected);
  }

  const fresh = expected?.effect.added ?? [];
  const missed =
    expected !== undefined &&
    (!didSomething(result.effect) || (fresh.length > 0 && result.missed.length === fresh.length));
  const isGone = lostThePage(visit, result);
  const isWorthIt = missed || isGone || result.effect.added.some(isErrorMessage);
  const wanted = photograph ? didSomething(result.effect) : isWorthIt;
  const shot = wanted
    ? await visit.takeShot(
        `step-${step.index}`,
        `The page after pressing ${inQuotes(step.target.name)}`,
        mark && !isGone ? [mark] : [],
      )
    : undefined;
  return done('done', {
    effect: result.effect,
    words: result.words,
    ...(result.isEmpty ? { isEmpty: true } : {}),
    ...(result.isUnfinished ? { isUnfinished: true } : {}),
    missedText: result.missed,
    staleText: result.stale,
    ...(mark ? { mark } : {}),
    ...(shot ? { shot } : {}),
  });
}

function markOf(at: Located, step: PlannedStep): Mark | undefined {
  return at.box && !at.isOutside ? { ...at.box, label: step.target.name } : undefined;
}

interface Watched extends Pick<WatchResult, 'words' | 'missed' | 'stale'> {
  effect: Effect;
  isEmpty?: true;
  isUnfinished?: true;
}

async function pressAndWatch(
  visit: OpenVisit,
  step: PlannedStep,
  at: Located,
  expected: StepResult | undefined,
): Promise<Watched> {
  const { page, outside } = visit;
  const before: Outside = { ...outside };
  const already = new Set(visit.waiting);
  await watch(page, step);
  if (visit.who.context?.hasTouch) await page.touchscreen.tap(at.x, at.y);
  else await page.mouse.click(at.x, at.y, { delay: 20 });

  // Wait a little longer than it took the normal visitors.
  const patience = Math.min(4000, Math.max(1500, (expected?.effect.afterMs ?? 0) * 3 + 500));
  const from = Date.now();
  while (Date.now() - from < patience) {
    const moved = await hasChanged(page).catch(() => true);
    if (moved || isDifferent(before, outside)) break;
    await sleep(50);
  }
  await sleep(80);
  const isDone = await seeWhereItLeads(visit, already);

  const { words, isEmpty, missed, stale, ...effect } = await stopWatch(
    page,
    expected?.effect.added,
    expected?.effect.removed,
  );
  const kinds: EffectKind[] = [...effect.kinds];
  if (outside.popups > before.popups && !kinds.includes('popup')) kinds.push('popup');
  if (outside.downloads > before.downloads) kinds.push('download');
  if (outside.dialogs > before.dialogs && !kinds.includes('dialog')) kinds.push('dialog');
  if (outside.departures > before.departures && !kinds.includes('url')) kinds.push('url');
  return {
    effect: { ...effect, kinds },
    words,
    ...(isEmpty ? { isEmpty } : {}),
    ...(isDone && !effect.added.some(isProgress) ? {} : { isUnfinished: true }),
    missed,
    stale,
  };
}

/**
 * A control can load the next part of an app. Everybody waits for that, because later visitors get the
 * same files from the shelf and would see more than the first ones. Data can take forever, so it only
 * counts when there is hardly anything left to read without it. Says whether everything arrived.
 */
async function seeWhereItLeads(visit: OpenVisit, already: ReadonlySet<Request>): Promise<boolean> {
  const from = Date.now();
  for (;;) {
    await visit.settle(1500, 200);
    const open = [...visit.waiting].filter((request) => !already.has(request));
    if (open.length === 0) return true;
    if (Date.now() - from > LOADING_MS || visit.timeLeft() < RESERVE_MS) return false;
    if (!open.some(isPartOfThePage) && !lostThePage(visit, await look(visit.page))) return false;
  }
}

function isDifferent(a: Outside, b: Outside): boolean {
  return (
    a.popups !== b.popups || a.dialogs !== b.dialogs || a.downloads !== b.downloads || a.departures !== b.departures
  );
}

/** Closes what the last step opened and comes back when the page moved to another address. */
async function tidyUp(visit: OpenVisit): Promise<void> {
  const { page } = visit;
  await page.keyboard.press('Escape');
  const open = await page.evaluate((words) => {
    const kit = window.__12strangers;
    const dialog = kit.all('dialog[open], [role="dialog"], [role="alertdialog"]').find((el) => kit.isVisible(el));
    if (!dialog) return false;
    const isClose = new RegExp(words, 'i');
    const close = [...dialog.querySelectorAll('button, [role="button"]')].find((el) =>
      isClose.test(kit.nameOf(el).trim()),
    );
    if (close instanceof HTMLElement) close.click();
    return true;
  }, CLOSE);
  if (open) await sleep(200);
  // Many sites send everybody on to another address first, so home is where the visitor arrived.
  const home = withoutHash(visit.arrival.url || visit.url.href);
  if (withoutHash(page.url()) === home) return;
  // Going back can replace the whole page, and then there is nobody left to answer.
  await page.evaluate(() => history.back()).catch(() => undefined);
  await sleep(400);
  const sameDocument = await page.evaluate(() => window.__12strangers.handsOff).catch(() => false);
  if (!sameDocument || withoutHash(page.url()) !== home) await visit.reload();
}

/** Where a page is, without the parts that a page changes to remember an open tab. */
function withoutHash(address: string): string {
  const { origin, pathname } = new URL(address);
  return origin + pathname;
}
