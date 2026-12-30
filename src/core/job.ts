/** What everybody who goes to one page has in common, and how a single visit starts and ends. */

import type { Browser } from 'playwright-core';
import { answerBanner } from './consent.ts';
import { flag } from './shape.ts';
import type { SharedFiles } from './shared-files.ts';
import type { ConsentChoice, PlannedStep, RunOptions, Severity, StrangerDefinition, VisitOptions } from './types.ts';
import { isOpen, type OpenVisit, openVisit } from './visit.ts';
import { YOU } from './you.ts';

/** At 1.6 Mbit/s, this is enough for four megabytes. */
const REST_MS = 20_000;

export interface PageJob {
  browser: Browser;
  userAgent: string;
  url: URL;
  target: string | undefined;
  index: number;
  strangers: StrangerDefinition[];
  settings: VisitOptions;
  /** Values that must not come back out, wherever the page repeats them. */
  secrets: string[];
  ignore: ReadonlySet<string>;
  /** Fingerprints from the baseline, with the severity they had. */
  before: ReadonlyMap<string, Severity>;
  files: SharedFiles;
  /** See `Visit.usual`. Known once the normal visitors are back. */
  usual?: ReadonlySet<string> | undefined;
  /** See `Visit.usualFirstText`. */
  usualFirstText?: number | undefined;
  parallel: number;
  emit: NonNullable<RunOptions['onEvent']>;
}

/** Opens a visit, enforces its time limit and always closes it. */
export async function withVisit<T>(
  job: PageJob,
  who: StrangerDefinition,
  plan: PlannedStep[],
  label: string,
  work: (visit: OpenVisit) => Promise<T>,
  suspects?: ReadonlySet<string>,
): Promise<T> {
  const visit = await openVisit({
    browser: job.browser,
    userAgent: job.userAgent,
    who,
    url: job.url,
    options: job.settings,
    plan,
    label: `${job.index + 1}-${label}`,
    secrets: job.secrets,
    files: job.files,
    usual: job.usual,
    usualFirstText: job.usualFirstText,
    stocksFiles: who === YOU,
    ...(suspects ? { suspects } : {}),
  });
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      work(visit),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Timeout: the visit ran out of time')), job.settings.timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    await visit.close();
  }
}

/** Opens the page and waits until there is something to look at. */
export async function arrive(visit: OpenVisit, consent: ConsentChoice, onOpen?: () => void): Promise<void> {
  await visit.who.beforeLoad?.(visit);
  // Nobody looks at the result before the page is there. Until then, an error would end the whole run.
  for (const work of visit.pending) work.catch(() => undefined);
  await visit.load();
  if (isOpen(visit)) onOpen?.();
  await visit.staying(() => lookAround(visit, consent));
}

/**
 * Some pages show most of their text when the last picture is there. On a slow line
 * that is a long wait and not an empty page, so whoever got too little waits for it.
 */
export async function waitForTheRest(visit: OpenVisit, consent: ConsentChoice, usualWords: number): Promise<void> {
  if (visit.arrival.words >= usualWords / 2) return;
  const isLoading = await visit.page.evaluate(() => document.readyState !== 'complete').then(flag, () => false);
  if (!isLoading) return;
  const patience = Math.min(REST_MS, visit.timeLeft());
  await visit.page.waitForLoadState('load', { timeout: patience }).catch(() => undefined);
  visit.trace('waited for the rest of the page');
  await visit.staying(() => lookAround(visit, consent));
}

async function lookAround(visit: OpenVisit, consent: ConsentChoice): Promise<void> {
  if (visit.who.context?.javaScriptEnabled !== false) {
    const choice = visit.who.consent ?? consent;
    let answer = await answerBanner(visit.page, choice);
    visit.trace('looked for a cookie banner');
    if (answer.asked) await visit.settle(3000);
    await visit.page.evaluate(() => window.__12strangers.scan());
    await visit.settle(2000);
    visit.trace('scrolled through the page');
    if (!answer.asked) {
      // Many banners wait a moment before they ask.
      answer = await answerBanner(visit.page, choice);
      if (answer.asked) await visit.settle(3000);
    }
    if (answer.left) visit.banner = { root: answer.left.root, main: answer.left.frame === visit.page.mainFrame() };
    await visit.leaveOutBanner();
  }
  visit.arrival = await visit.snapshot();
  const sees = visit.who === YOU ? 'you see' : `${visit.who.name} sees`;
  const shot = await visit.takeShot('arrival', `The page as ${sees} it`);
  if (shot) visit.shot = shot;
  visit.trace(`arrived, ${visit.arrival.words} words`);
}
