/** The questions that a visit asks the kit in the page, and what counts as an answer. */

import type { Page } from 'playwright-core';
import { OFF_LIMITS } from '../data/denied.ts';
import type { Located, PlanOptions, WatchResult } from '../page/kit.ts';
import { type Check, flag, list, maybe, number, oneOf, path, place, record, target, text } from './shape.ts';
import type { EffectKind, PlannedStep, Snapshot, TextLine } from './types.ts';

const LINE = 400;

const snapshotOf = record<Snapshot>({
  url: text(4000),
  title: text(1000),
  lang: text(40),
  lines: list(record<TextLine>({ text: text(LINE), at: path, heading: flag }), 10_000),
  words: number,
  media: number,
  glimpsed: list(text(LINE), 6000),
});

const stepOf = record<PlannedStep>({
  index: number,
  target,
  tag: text(100),
  semantic: flag,
  focusable: flag,
  occurrence: number,
});

const locatedAs = record<Located>({
  found: flag,
  x: number,
  y: number,
  covered: flag,
  coveredBy: maybe(text(300)),
  isOff: flag,
  isOutside: flag,
  box: maybe(place),
});

const kindOf: Check<EffectKind> = oneOf('text', 'state', 'dialog', 'url', 'style', 'popup', 'scroll');

const watched = record<WatchResult>({
  kinds: list(kindOf, 9),
  added: list(text(LINE), 60),
  removed: list(text(LINE), 60),
  focusMoved: flag,
  announced: flag,
  afterMs: maybe(number),
  words: number,
  isEmpty: flag,
  missed: list(text(LINE), 60),
  stale: list(text(LINE), 60),
});

/** What is visible on the page at this moment. */
export async function look(page: Page): Promise<Snapshot> {
  return snapshotOf(await page.evaluate(() => window.__12strangers.snapshot()));
}

/** Milliseconds until a first piece of text could be read. Undefined while there is none. */
export async function firstTextAt(page: Page): Promise<number | undefined> {
  return maybe(number)(await page.evaluate(() => window.__12strangers?.firstText));
}

/** Places whose text changes on its own while nobody does anything. */
export async function restlessPlaces(page: Page, ms: number): Promise<string[]> {
  return list(path, 500)(await page.evaluate((time) => window.__12strangers.noteRestless(time), ms));
}

export async function controlsToTry(page: Page, options: PlanOptions): Promise<PlannedStep[]> {
  return list(stepOf, options.max)(await page.evaluate((o) => window.__12strangers.plan(o), options));
}

/** Brings a control into view and says where it is. */
export async function locate(page: Page, step: PlannedStep): Promise<Located> {
  return locatedAs(await page.evaluate((s) => window.__12strangers.locate(...s), [step, OFF_LIMITS] as const));
}

/** From now on, everything that happens counts as the effect of this control. */
export async function watch(page: Page, step: PlannedStep): Promise<void> {
  await page.evaluate((s) => window.__12strangers.watch(s), step);
}

export async function hasChanged(page: Page): Promise<boolean> {
  return flag(await page.evaluate(() => window.__12strangers.changed()));
}

/** Says what happened since `watch`, and what of the text that a normal visitor gets and loses. */
export async function stopWatch(page: Page, added?: string[], removed?: string[]): Promise<WatchResult> {
  return watched(await page.evaluate(([a, r]) => window.__12strangers.stopWatch(a, r), [added, removed] as const));
}
