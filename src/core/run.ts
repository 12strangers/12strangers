/** Sends everybody to every page and collects what they say. */

import { availableParallelism } from 'node:os';
import { VERSION } from '../version.ts';
import { openBrowser } from './browser.ts';
import type { PageJob } from './job.ts';
import { recognize } from './judge.ts';
import { sendNormalVisitors, sendTwoMore } from './normal-visits.ts';
import { checkOptions, settingsFrom } from './options.ts';
import { cleanUrl, secretsIn, without } from './redact.ts';
import { createSharedFiles } from './shared-files.ts';
import { sendStranger } from './stranger-visits.ts';
import type {
  Normal,
  PageReport,
  Report,
  RunOptions,
  StrangerDefinition,
  Totals,
  Verdict,
  VisitReport,
} from './types.ts';

export async function run(options: RunOptions): Promise<Report> {
  const started = Date.now();
  const { urls, strangers, ignore, login } = checkOptions(options);
  const settings = settingsFrom(options);
  const secrets = secretsIn(settings.headers, login, urls);
  const before = new Map(options.baseline?.map(({ fingerprint, severity }) => [fingerprint, severity]));
  const browser = await openBrowser(options);
  try {
    const session = await browser.newBrowserCDPSession();
    const { product, userAgent } = await session.send('Browser.getVersion');
    await session.detach();
    const pages: PageReport[] = [];
    for (const [index, url] of urls.entries())
      pages.push(
        await visitPage({
          browser,
          userAgent: userAgent.replace('Headless', ''),
          url,
          target: options.targets?.[index],
          index,
          strangers,
          settings,
          secrets,
          ignore,
          before,
          files: createSharedFiles(),
          parallel: options.parallel ?? Math.min(6, Math.max(2, Math.floor(availableParallelism() / 2))),
          emit: options.onEvent ?? (() => undefined),
        }),
      );
    return {
      schemaVersion: 1,
      tool: { name: '12strangers', version: VERSION },
      startedAt: new Date(started).toISOString(),
      durationMs: Date.now() - started,
      browser: product.replace('Headless', ''),
      pages,
      totals: totalsOf(pages, strangers),
    };
  } finally {
    await browser.close().catch(() => undefined);
  }
}

async function visitPage(job: PageJob): Promise<PageReport> {
  const { url, strangers, emit } = job;
  const address = cleanUrl(url);
  const target = job.target ? { target: job.target } : {};
  emit({ type: 'page-start', url: address, ...target, strangers });
  const { yardstick, ...result } = await sendNormalVisitors(job);
  const { report: normal, ...place } = without(job.secrets, result);
  emit({ type: 'normal-done', url: address, normal });
  const visits: VisitReport[] = [];
  if (yardstick) {
    let more: Promise<Normal> | undefined;
    const askMore = (): Promise<Normal> => {
      more ??= sendTwoMore(job, yardstick.normal);
      return more;
    };
    const { usual, usualFirstText } = yardstick;
    const queue = [...strangers.entries()].sort(
      ([, a], [, b]) => Number(b.takesLonger ?? false) - Number(a.takesLonger ?? false),
    );
    const work = async (): Promise<void> => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const [position, who] = next;
        emit({ type: 'visit-start', url: address, id: who.id });
        const seen = without(
          job.secrets,
          await sendStranger({ ...job, usual, usualFirstText }, who, yardstick, askMore),
        );
        const visit = { ...seen, findings: seen.findings.map((finding) => recognize(finding, job.before)) };
        visits[position] = visit;
        emit({ type: 'visit-done', url: address, visit });
      }
    };
    await Promise.all(Array.from({ length: Math.min(job.parallel, strangers.length) }, work));
  }
  const page: PageReport = { url: address, ...target, ...place, normal, visits };
  emit({ type: 'page-done', page });
  return page;
}

const ORDER: Verdict[] = ['turned-away', 'struggled', 'unsure', 'got-in'];

function totalsOf(pages: PageReport[], strangers: StrangerDefinition[]): Totals {
  // Nobody is sent to a page that does not even open for a normal visitor.
  const sent = strangers.filter((who) => pages.some((page) => page.visits.some((visit) => visit.id === who.id)));
  const totals: Totals = { strangers: sent.length, gotIn: 0, struggled: 0, turnedAway: 0, unsure: 0 };
  for (const who of sent) {
    const verdicts = pages.flatMap((page) => page.visits.filter((v) => v.id === who.id).map((v) => v.verdict));
    const worst = ORDER.find((verdict) => verdicts.includes(verdict)) ?? 'unsure';
    if (worst === 'got-in') totals.gotIn++;
    else if (worst === 'struggled') totals.struggled++;
    else if (worst === 'turned-away') totals.turnedAway++;
    else totals.unsure++;
  }
  return totals;
}
