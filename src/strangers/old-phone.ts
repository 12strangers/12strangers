import { hasChanged, locate, stopWatch, watch } from '../core/ask.ts';
import { compare } from '../core/common.ts';
import { devServerOf } from '../core/dev-server.ts';
import { CannotTell } from '../core/judge.ts';
import { cleanUrl } from '../core/redact.ts';
import { quote } from '../core/sentences.ts';
import { list, maybe, number, path } from '../core/shape.ts';
import type { Exhibit, FindingInput, PlannedStep, Shot, StrangerDefinition, Visit } from '../core/types.ts';
import { sleep } from '../core/visit.ts';

// The same slow 4G that Lighthouse applies in the browser: 1.6 Mbit/s with 150 ms round trips.
const NETWORK = {
  offline: false,
  latency: 562.5,
  downloadThroughput: (1.6 * 1024 * 1024 * 0.9) / 8,
  uploadThroughput: (750 * 1024 * 0.9) / 8,
};
/** What `measureSpeed` says about a phone for which JavaScript takes four times as long as on a fast desktop computer. */
const PHONE_SPEED = 0.65;
const TOO_BUSY =
  'this computer was too busy to act like a slow phone. Close other programs, or send fewer at once with --parallel 1.';
/** After this long, nobody keeps tapping. */
const DEAF_LIMIT_MS = 12_000;
const MB = 1_000_000;

interface Download {
  url: string;
  /** Size on the wire as announced by the server, or what has arrived when it did not say. */
  bytes: number;
  announced: boolean;
  unpacked: number;
  onTheWire: number;
  /** Milliseconds from opening the page until all of it was there. */
  arrivedAt?: number;
}

interface EarlyTap {
  step: PlannedStep;
  /** Milliseconds from the first tap until one of the taps did something. Undefined when none did. */
  deafFor?: number;
}

export const oldPhone: StrangerDefinition = {
  id: 'old-phone',
  name: 'The Old Phone',
  line: 'Has a phone from years ago and a weak signal.',
  why: '13% of the people who use mobile internet still do so on a 3G smartphone or a feature phone. Your laptop is not a typical visitor.',
  source: {
    label: 'GSMA, 2026',
    url: 'https://www.gsma.com/somic/wp-content/uploads/2026/09/The-State-of-Mobile-Internet-Connectivity-2026.pdf',
  },
  welcome: 'Got the page on a slow phone without giving up.',
  context: { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  walk: 'look',
  downloadsEverything: true,
  takesLonger: true,
  // A small screen may leave things out on purpose.
  skipCommon: ['missing-content'],
  rules: [
    {
      id: 'slow-to-show',
      severity: 'friction',
      needsSecondVisit: true,
      title: 'It takes too long until there is something to read',
      means: 'The screen stays white for so long that most people would leave.',
      fix: 'Look at what has to arrive before the first text: scripts in the head without `defer`, large style sheets, and content that only appears after JavaScript has run. Send the text in the HTML and load the rest later.',
      refs: [{ label: 'web.dev: optimize Largest Contentful Paint', url: 'https://web.dev/articles/optimize-lcp' }],
    },
    {
      id: 'heavy-page',
      severity: 'friction',
      title: 'The page is very heavy',
      means: 'It costs time, battery and, on many contracts, money.',
      fix: 'Start with the largest files listed here. Resize pictures to the size they are shown in, use AVIF or WebP, add `loading="lazy"` to pictures further down, and split large scripts.',
      refs: [{ label: 'web.dev: fast load times', url: 'https://web.dev/explore/fast' }],
    },
    {
      id: 'lost-tap',
      severity: 'friction',
      needsSecondVisit: true,
      title: 'The first tap is ignored',
      means: 'The page looks ready before it is. The person taps, nothing happens, and they tap again or leave.',
      fix: 'Make controls work without waiting for the whole bundle: use native elements such as `<details>` and links, split the code, and hydrate important parts first. Until then, show that the control is not ready.',
      refs: [{ label: 'web.dev: optimize Interaction to Next Paint', url: 'https://web.dev/articles/optimize-inp' }],
    },
  ],

  excuse({ first }) {
    const server = devServerOf(first);
    return server
      ? `this page comes from a development server (${server}), whose files are much larger than the ones your visitors get. Build the site and send the Old Phone to the result.`
      : undefined;
  },

  async beforeLoad(visit) {
    const cdp = await visit.cdp();
    const downloads = new Map<string, Download>();
    visit.notes['downloads'] = downloads;
    let page: { frameId: string | undefined; opened: number } | undefined;
    cdp.on('Network.requestWillBeSent', ({ requestId, loaderId, frameId, timestamp, redirectResponse }) => {
      const isDocument = requestId === loaderId && !redirectResponse;
      if (isDocument && (!page || page.frameId === frameId)) page = { frameId, opened: timestamp };
    });
    cdp.on('Network.responseReceived', ({ requestId, response, type }) => {
      // Video and sound play while they load, so nobody waits for all of it.
      if (type === 'Media' || !/^https?:/.test(response.url)) return;
      const announced = Number(
        Object.entries(response.headers).find(([name]) => name.toLowerCase() === 'content-length')?.[1] ?? 0,
      );
      const bytes = Number.isFinite(announced) ? announced : 0;
      downloads.set(requestId, { url: response.url, bytes, announced: bytes > 0, unpacked: 0, onTheWire: 0 });
    });
    cdp.on('Network.dataReceived', ({ requestId, encodedDataLength, dataLength }) => {
      const file = downloads.get(requestId);
      if (!file) return;
      // Chrome counts every byte in both numbers, often in different events, so they must not be added up together.
      file.unpacked += dataLength;
      file.onTheWire += encodedDataLength;
      if (!file.announced) file.bytes = file.onTheWire || file.unpacked;
    });
    cdp.on('Network.loadingFinished', ({ requestId, encodedDataLength, timestamp }) => {
      const file = downloads.get(requestId);
      if (!file) return;
      // The final size on the wire. Zero for answers that never travelled.
      if (encodedDataLength > 0) file.bytes = encodedDataLength;
      if (page) file.arrivedAt = (timestamp - page.opened) * 1000;
    });
    await slowDown(visit);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', NETWORK);
    visit.pending.push(tapEarly(visit));
  },

  async check(visit, normal) {
    if (visit.isMixedUp)
      throw new CannotTell('the page sends to one address while it loads and after a tap, so it may lack something.');
    const findings: FindingInput[] = [];
    const first = visit.log.firstTextAt;
    const unasked = new Set(await visit.page.evaluate(picturesFurtherDown).then(list(path, 5000), () => []));
    const downloads = [...(visit.notes['downloads'] as Map<string, Download>).values()]
      .filter((file) => !unasked.has(file.url))
      .sort((a, b) => b.bytes - a.bytes);
    const blank = visit.notes['blank'] as Shot | undefined;
    const exhibits: Exhibit[] = blank ? compare('After 5 seconds', normal, { ...visit, shot: blank }) : [];
    // A game without a single word is not slow because no word appears.
    const hasText = visit.usualFirstText !== undefined;
    // A photo can fill the first screen of a phone, with all of the text further down.
    const isBelow =
      first === undefined &&
      visit.arrival.words >= normal.first.arrival.words / 2 &&
      number(await visit.page.evaluate(lettersOnScreen)) < 20;
    if (isBelow) visit.doubt = 'the first screen on their phone has no text, so we cannot say when it was ready.';
    const isLate = hasText && !isBelow && (first === undefined || first > 7000);
    const early = downloads.filter((file) => file.arrivedAt !== undefined && file.arrivedAt <= (first ?? 0));
    const tap = visit.notes['tap'] as EarlyTap | undefined;
    const isDeaf = tap !== undefined && (tap.deafFor === undefined || tap.deafFor > 1500);
    // A busy computer can make a page late. It cannot make its files larger.
    const isHeavy = secondsFor(sizeOf(early)) > 5;
    const isBusy = ((isLate && !isHeavy) || isDeaf) && (await isTooBusy(visit));
    if (isBusy) visit.doubt = TOO_BUSY;
    if (isLate && (isHeavy || !isBusy)) {
      findings.push({
        rule: 'slow-to-show',
        severity: first === undefined || first > 15_000 ? 'blocker' : 'friction',
        title:
          first === undefined
            ? 'They waited, and no text ever appeared.'
            : `They waited ${(first / 1000).toFixed(1)} seconds for the first line of text.`,
        facts: [
          ...early
            .filter((file) => file.bytes > MB / 20)
            .slice(0, 3)
            .map((file) => ({ label: 'Came first', value: `${megabytes(file.bytes)}, ${cleanUrl(file.url)}` })),
          { label: 'Connection', value: '1.6 Mbit/s, 150 ms away' },
          { label: 'Processor', value: 'four times slower than a fast desktop computer' },
        ],
        exhibits,
        certain: isHeavy,
      });
    }

    const total = sizeOf(downloads);
    // The median home page on phones weighs 2.6 MB (HTTP Archive, December 2026).
    if (total > 3 * MB) {
      const heaviest = downloads.filter((file) => file.bytes > MB / 20).slice(0, 4);
      const seconds = Math.round(secondsFor(total));
      findings.push({
        rule: 'heavy-page',
        severity: total > 5 * MB ? 'friction' : 'note',
        title: `The page weighs ${megabytes(total)}. On their connection that takes about ${seconds} seconds.`,
        facts: heaviest.map((file) => ({ label: megabytes(file.bytes), value: cleanUrl(file.url) })),
      });
    }

    if (tap && isDeaf && !isBusy) {
      // Only blame the page when the same tap works once everything has arrived.
      const works = tap.deafFor !== undefined || (await tapOnce(visit, tap.step, 2500)) !== undefined;
      const seconds = ((tap.deafFor ?? DEAF_LIMIT_MS) / 1000).toFixed(1);
      if (works)
        findings.push({
          rule: 'lost-tap',
          severity: (tap.deafFor ?? DEAF_LIMIT_MS) > 4000 ? 'friction' : 'note',
          title: `They could see ${quote(tap.step.target)} and tapped it, but it ignored them for ${tap.deafFor === undefined ? 'more than ' : ''}${seconds} seconds.`,
          normally: 'Once everything has loaded, the same tap works right away.',
          targets: [tap.step.target],
        });
    }
    return findings;
  },
};

const megabytes = (bytes: number): string => `${(bytes / MB).toFixed(1)} MB`;
const sizeOf = (files: Download[]): number => files.reduce((sum, file) => sum + file.bytes, 0);
/** How long their connection is busy with so many bytes, even in the best case. */
const secondsFor = (bytes: number): number => bytes / NETWORK.downloadThroughput;

/** Runs in the page: how much text is there before anybody scrolls? */
function lettersOnScreen(): number {
  const kit = window.__12strangers;
  scrollTo({ top: 0, behavior: 'instant' });
  return kit
    .lines()
    .filter(({ at }) => {
      const box = kit.find(at)?.getBoundingClientRect();
      return box !== undefined && box.bottom > 0 && box.top < innerHeight;
    })
    .reduce((sum, { text }) => sum + text.length, 0);
}

/** Runs in the page: pictures that wait until somebody scrolls down to them. Only our own scan did that. */
function picturesFurtherDown(): string[] {
  return [...document.images]
    .filter((img) => img.loading === 'lazy' && img.getBoundingClientRect().top + scrollY > innerHeight * 2)
    .map((img) => img.currentSrc);
}

/** Runs in an empty page: how many rounds of simple work fit into a millisecond? */
function measureSpeed(): number {
  const list = Array.from({ length: 2000 }, (_, i) => (i * 7919) % 2003);
  const work = (ms: number): number => {
    let rounds = 0;
    const from = performance.now();
    while (performance.now() - from < ms) if ([...list].sort((a, b) => a - b).join(',') !== '') rounds++;
    return rounds / (performance.now() - from);
  };
  // The first rounds are slow, because the browser is still translating the code.
  work(40);
  return work(120);
}

/**
 * Computers differ, and a busy one is slower than an idle one. So the processor is
 * not made four times slower, but slowed down until it works like the one in the phone.
 */
async function slowDown(visit: Visit): Promise<void> {
  const cdp = await visit.cdp();
  let rate = (await visit.page.evaluate(measureSpeed)) / PHONE_SPEED;
  const setRate = async (): Promise<void> => {
    visit.notes['rate'] = Math.max(1, rate);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: Math.max(1, rate) });
  };
  for (let tries = 0; tries < 4 && rate > 1; tries++) {
    await setRate();
    // Windows holds a page back for much longer than it was told to.
    const speed = await visit.page.evaluate(measureSpeed);
    if (speed > PHONE_SPEED * 0.8) return;
    rate = 1 + (rate - 1) * (speed / PHONE_SPEED);
  }
  await setRate();
}

/** An empty page, slowed down in the same way: is it much slower than the phone by now? Then a delay proves nothing. */
async function isTooBusy(visit: Visit): Promise<boolean> {
  const context = await visit.context.browser()?.newContext();
  if (!context) return false;
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: visit.notes['rate'] as number });
    return (await page.evaluate(measureSpeed)) < PHONE_SPEED * 0.5;
  } finally {
    await context.close();
  }
}

/** Taps the first known control the moment it can be seen, and again every second, like an impatient person. */
async function tapEarly(visit: Visit): Promise<void> {
  const { page } = visit;
  let ready = false;
  while (!ready && visit.timeLeft() > 40_000) {
    await sleep(150);
    const age = await page
      .evaluate(() => (window.__12strangers?.firstText === undefined ? performance.now() : undefined))
      .then(maybe(number), () => 0);
    ready = age === undefined;
    if (age && age > 5000 && page.url() !== 'about:blank')
      visit.notes['blank'] ??= await visit.takeShot('still-blank', 'The page on the phone after 5 seconds');
    // Some pages never show a word. Where nothing can be tapped, there is no reason to wait for one.
    if (age && age > 5000 && visit.plan.length === 0) return;
  }
  if (!ready || !visit.usual) return;
  for (const step of visit.plan) {
    const at = await locate(page, step).catch(() => undefined);
    // A button that is switched off until its script is there asks people to wait, and they do.
    if (!at?.found || at.covered || at.isOff) continue;
    // The page still has to load, but nothing that comes from the tap may reach the server.
    await visit.handsOff(true, visit.usual);
    const from = Date.now();
    const tap: EarlyTap = { step };
    visit.notes['tap'] = tap;
    while (Date.now() - from < DEAF_LIMIT_MS) {
      const before = Date.now() - from;
      const after = await tapOnce(visit, step, 1000).catch(() => undefined);
      if (after === undefined) continue;
      tap.deafFor = before + after;
      break;
    }
    await page.keyboard.press('Escape');
    return;
  }
}

/** Taps a control and returns how long it took until something changed. */
async function tapOnce(visit: Visit, step: PlannedStep, patience: number): Promise<number | undefined> {
  const { page } = visit;
  const at = await locate(page, step);
  if (!at.found || at.covered) return undefined;
  await watch(page, step);
  const from = Date.now();
  await page.touchscreen.tap(at.x, at.y);
  while (Date.now() - from < patience) {
    await sleep(100);
    if (!(await hasChanged(page))) continue;
    const waited = Date.now() - from;
    await sleep(250);
    const effect = await stopWatch(page);
    if (effect.kinds.length > 0) return waited;
    // Something else moved. Keep watching for the real thing.
    await watch(page, step);
  }
  await stopWatch(page);
  return undefined;
}
