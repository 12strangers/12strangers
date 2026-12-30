/** One visitor, one fresh browser profile, one page. */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, CDPSession, Page, Request } from 'playwright-core';
import { firstTextAt, look } from './ask.ts';
import { isPartOfThePage, listen, type Outside } from './background.ts';
import { guardRequests, guardSockets, sendHeaders } from './guards.ts';
import { CannotTell } from './judge.ts';
import { ensureKit, preloadKit } from './kit-loader.ts';
import { createLock, type Lock } from './lock.ts';
import { cleanText } from './redact.ts';
import { number } from './shape.ts';
import type { SharedFiles } from './shared-files.ts';
import { createTrace, type Trace } from './trace.ts';
import type {
  Mark,
  PlannedStep,
  Shot,
  Snapshot,
  StepResult,
  StrangerDefinition,
  Visit,
  VisitOptions,
} from './types.ts';
import { YOU } from './you.ts';

export interface VisitSetup {
  browser: Browser;
  /** The browser's own user agent, without the word "Headless". */
  userAgent: string;
  who: StrangerDefinition;
  url: URL;
  options: VisitOptions;
  plan: PlannedStep[];
  usual?: ReadonlySet<string> | undefined;
  usualFirstText?: number | undefined;
  /** Start of every screenshot name, unique per page and visitor. */
  label: string;
  /** Values that must not come back out, wherever the page repeats them. */
  secrets?: readonly string[];
  files?: SharedFiles;
  /** True for the normal visitors, who fill the shelf for everybody else. */
  stocksFiles?: boolean;
  suspects?: ReadonlySet<string>;
}

export interface OpenVisit extends Visit {
  readonly outside: Outside;
  /** Requests that are still on their way. */
  readonly waiting: ReadonlySet<Request>;
  readonly writes: Lock['writes'];
  readonly signal: AbortSignal;
  readonly trace: Trace;
  load(): Promise<void>;
  /** Waits until nothing is loading and the page has been still for `stillMs`. */
  settle(maxMs?: number, stillMs?: number): Promise<void>;
  /** Parts of the page that move by themselves, so that they are not taken for the effect of a click. */
  ignoreMoving(paths: Iterable<string>): Promise<void>;
  /** People do not come for a cookie banner. When nobody answers it, its text is not compared. */
  leaveOutBanner(): Promise<void>;
  /** Does something on the page, and does it again when a script sends everybody to another page meanwhile. */
  staying<T>(work: () => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const EMPTY: Snapshot = { url: '', title: '', lang: '', lines: [], words: 0, media: 0, glimpsed: [] };
/** What the browser says when the page we were looking at was replaced by another one. */
const MOVED_ON = /execution context was destroyed|cannot find context|frame was detached|navigat/i;
const MOVES = 4;

export const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

const NOT_A_PAGE =
  /^(image|audio|video)\/|^text\/(?!html$)|^application\/(pdf|zip|octet-stream|javascript|xml|(rss|atom)\+xml|(.+\+)?json)$/;

/** The type of what is at the address, when browsers show it but it is not a page. */
export function fileType({ contentType = '' }: Visit): string | undefined {
  const type = (contentType.split(';')[0] ?? '').trim().toLowerCase();
  if (!NOT_A_PAGE.test(type)) return undefined;
  // The server can write a whole sentence here.
  return /^[\w.+-]{1,60}\/[\w.+-]{1,60}$/.test(type) ? type : 'of an unknown type';
}

/** Behind an error code there is no page to wait for, and in a file neither. */
export const isOpen = (visit: Visit): boolean =>
  (visit.status === undefined || visit.status < 400) && fileType(visit) === undefined;

export async function openVisit(setup: VisitSetup): Promise<OpenVisit> {
  const { browser, who, url, options, plan, label } = setup;
  const userAgent = who.context?.userAgent ?? introduce(setup.userAgent, who.context?.isMobile === true);
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    locale: 'en-US',
    timezoneId: 'UTC',
    colorScheme: 'light',
    reducedMotion: 'no-preference',
    forcedColors: 'none',
    serviceWorkers: 'block',
    acceptDownloads: false,
    userAgent,
    ...(options.storageState ? { storageState: options.storageState } : {}),
    ...who.context,
  });
  context.setDefaultTimeout(10_000);
  const scripted = who.context?.javaScriptEnabled !== false;
  if (scripted) await preloadKit(context);
  const page = await context.newPage();

  const deadline = Date.now() + options.timeoutMs;
  const abort = new AbortController();
  const trace = createTrace(label, setup.secrets);
  const { log, outside, waiting } = listen(context, page);
  const lock = createLock({ page, allowWrites: options.allowWrites, scripted });
  const files = who.downloadsEverything ? undefined : setup.files;
  const guards = { context, page, options, lock, outside, files };
  await guardRequests(guards);
  await guardSockets(guards);
  await sendHeaders(guards, url.origin);
  if (setup.stocksFiles) context.on('response', (response) => setup.files?.keep(response));

  const moving = new Set<string>();
  let session: Promise<CDPSession> | undefined;
  let shots = 0;
  const visit: OpenVisit = {
    who,
    page,
    context,
    url,
    userAgent,
    log,
    options,
    plan,
    ...(setup.usual ? { usual: setup.usual } : {}),
    ...(setup.usualFirstText === undefined ? {} : { usualFirstText: setup.usualFirstText }),
    writes: lock.writes,
    get isMixedUp() {
      return lock.isMixedUp;
    },
    arrival: EMPTY,
    departure: EMPTY,
    steps: [] as StepResult[],
    notes: {},
    skip: new Set(who.skipCommon),
    ...(setup.suspects ? { suspects: setup.suspects } : {}),
    pending: [],
    outside,
    waiting,
    signal: abort.signal,
    trace,

    cdp() {
      session ??= context.newCDPSession(page);
      return session;
    },

    timeLeft: () => Math.max(0, deadline - Date.now()),

    handsOff: (on, except) => lock.turn(on, except),

    async load() {
      const response = await page.goto(url.href, { waitUntil: 'commit', timeout: Math.min(30_000, visit.timeLeft()) });
      const type = response?.headers()['content-type'];
      if (response) visit.status = response.status();
      if (type) visit.contentType = type;
      trace(`answered with ${visit.status}`);
      await page
        .waitForLoadState('domcontentloaded', { timeout: Math.min(30_000, visit.timeLeft()) })
        .catch(() => undefined);
      // Pictures may take forever on a slow phone, and nobody waits for the last one.
      const patience = who.downloadsEverything ? 1500 : 8000;
      await page.waitForLoadState('load', { timeout: Math.min(patience, visit.timeLeft()) }).catch(() => undefined);
      await visit.staying(async () => {
        await ensureKit(page);
        trace('loaded');
        if (options.waitFor && isOpen(visit))
          await waitFor(page, options.waitFor, Math.min(20_000, visit.timeLeft())).catch((error) => {
            // When only a stranger never gets it, that is what they came to find out.
            if (who === YOU || !(error instanceof CannotTell)) throw error;
          });
        await visit.settle();
        trace('settled');
        const inside = page.frames().find((frame) => frame !== page.mainFrame() && /^https?:/.test(frame.url()));
        if (inside) visit.innerFrame = inside.url();
        if (!scripted || !isOpen(visit)) return;
        const first = await firstText(page, Math.min(6000, visit.timeLeft()));
        if (first !== undefined) log.firstTextAt = first;
      });
      await Promise.allSettled(visit.pending.splice(0));
      trace(`readable after ${log.firstTextAt} ms`);
    },

    async staying(work) {
      for (let moves = 1; ; moves++) {
        try {
          return await work();
        } catch (error) {
          if (moves === MOVES || visit.timeLeft() === 0 || !MOVED_ON.test(String(error))) throw error;
          trace('was sent to another page');
          await page.waitForLoadState('domcontentloaded', { timeout: Math.min(15_000, visit.timeLeft()) });
          await ensureKit(page).catch(() => undefined);
          await visit.settle();
        }
      }
    },

    async firstTextForYou() {
      const { shotsDir: _, ...plain } = options;
      const you = await openVisit({ ...setup, who: YOU, plan: [], label: `${label}-you`, options: plain });
      try {
        await you.load();
        return you.log.firstTextAt;
      } catch {
        return undefined;
      } finally {
        await you.close();
      }
    },

    async settle(maxMs = 25_000, stillMs = 400) {
      const from = Date.now();
      let calmSince = 0;
      while (Date.now() - from < maxMs && visit.timeLeft() > 0) {
        const asked = Date.now();
        const open = [...waiting];
        const patience = asked - from < 6000 ? open : open.filter(isPartOfThePage);
        const quiet = scripted
          ? await page.evaluate(() => performance.now() - (window.__12strangers?.lastChange ?? 0)).then(number, () => 0)
          : 1000;
        // Some pages never stop moving. An idle network for a while is good enough then.
        const calm = patience.length === 0 && (quiet > stillMs || asked - from > 3500);
        // A script that keeps the page busy also keeps us waiting for the answer above,
        // so one calm moment is not enough: right after it, everything may change.
        if (!calm || Date.now() - asked > 300) calmSince = 0;
        else if (calmSince === 0) calmSince = asked;
        else if (asked - calmSince >= stillMs / 3) return;
        await sleep(50);
      }
    },

    async reload() {
      // Without this step, an address that only differs behind the "#" would not start the page again.
      await page.goto('about:blank').catch(() => undefined);
      await lock.comeBack(visit.load);
      await visit.ignoreMoving([]);
      await visit.leaveOutBanner();
    },

    async leaveOutBanner() {
      const { banner } = visit;
      if (banner?.main) await page.evaluate((root) => window.__12strangers.leaveOut(root), banner.root);
    },

    async ignoreMoving(paths) {
      for (const path of paths) moving.add(path);
      if (scripted && moving.size > 0)
        await page.evaluate(
          (all) => {
            for (const path of all) window.__12strangers.restless.add(path);
          },
          [...moving],
        );
    },

    async snapshot() {
      await ensureKit(page);
      const snapshot = await look(page);
      return { ...snapshot, url: page.url(), title: cleanText(snapshot.title, 200) };
    },

    async takeShot(name, alt, marks): Promise<Shot | undefined> {
      if (!options.shotsDir) return undefined;
      const size = page.viewportSize() ?? { width: 1280, height: 800 };
      const file = `${label}-${String(shots++).padStart(2, '0')}-${name}.jpg`;
      try {
        const small = size.width < 600;
        // The browser holds a screenshot back until the page paints for the first
        // time, and then shows what came later. Until then people look at white.
        const painted = await page.evaluate(() => performance.getEntriesByType('paint').length > 0);
        const picture = painted
          ? await page.screenshot({
              type: 'jpeg',
              quality: small ? 68 : 72,
              scale: small ? 'device' : 'css',
              timeout: 6000,
            })
          : await photographNothing(browser, size);
        mkdirSync(options.shotsDir, { recursive: true });
        writeFileSync(join(options.shotsDir, file), picture);
      } catch {
        // A page that never paints cannot be photographed. The finding still stands.
        return undefined;
      }
      const shot: Shot = { file: `shots/${file}`, width: size.width, height: size.height, alt };
      const visible = marks?.filter(inView);
      if (visible && visible.length > 0) shot.marks = visible;
      return shot;
    },

    async close() {
      abort.abort();
      await context.close().catch(() => undefined);
    },
  };
  return visit;
}

async function photographNothing(browser: Browser, viewport: { width: number; height: number }): Promise<Buffer> {
  const context = await browser.newContext({ viewport });
  try {
    return await (await context.newPage()).screenshot({ type: 'jpeg', quality: 60 });
  } finally {
    await context.close();
  }
}

/** Waits for what `--wait-for` asks for, and says so when it never comes. */
async function waitFor(page: Page, selector: string, timeout: number): Promise<void> {
  try {
    await page.locator(selector).first().waitFor({ state: 'visible', timeout });
  } catch (error) {
    if (/Timeout \d+ms exceeded/.test(String(error)))
      throw new CannotTell(`nothing visible matched "${selector}" within ${Math.round(timeout / 1000)} seconds.`);
    if (/selector/i.test(String(error))) throw new CannotTell(`browsers do not understand the selector "${selector}".`);
    throw error;
  }
}

/** Waits a little for text, because some pages stay invisible on purpose for a few seconds. */
async function firstText(page: Page, patience: number): Promise<number | undefined> {
  const from = Date.now();
  for (;;) {
    const at = await firstTextAt(page);
    if (at !== undefined || Date.now() - from > patience) return at;
    await sleep(100);
  }
}

/** Phones introduce themselves differently, and some sites care. */
function introduce(userAgent: string, mobile: boolean): string {
  const base = mobile
    ? userAgent.replace(/\([^)]*\)/, '(Linux; Android 10; K)').replace(/ Safari\//, ' Mobile Safari/')
    : userAgent;
  return `${base} 12strangers`;
}

const inView = (mark: Mark): boolean => mark.x < 1 && mark.y < 1 && mark.x + mark.w > 0 && mark.y + mark.h > 0;
