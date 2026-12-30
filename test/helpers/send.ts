/**
 * Sends strangers to a site that is already running, for tests that need more
 * than one server or want to look at the servers afterwards.
 *
 *   const { page, report } = await send(site.url, ['blocker'], { headers });
 *
 * Like everything in here, it never lets anybody out into the real internet.
 */

import assert from 'node:assert/strict';
import { run } from '../../src/core/run.ts';
import type { PageReport, Report, RunOptions } from '../../src/core/types.ts';
import { fakeInternet, page, type Received, type Reply } from './site.ts';

/** Enough words that the common checks have something to compare. */
export const WORDS =
  'We bake every morning, by hand, with good flour, water, salt and a lot of patience. The shop opens at seven and closes when the shelves are empty, which is usually around noon. On Mondays we sleep.';

export interface Sent {
  report: Report;
  page: PageReport;
  /** One line per visitor, for the message of a failed assertion. */
  summary: string;
}

export async function send(
  url: string,
  only: string[],
  options: Omit<RunOptions, 'urls' | 'only'> = {},
): Promise<Sent> {
  const report = await run({ fakeInternet: fakeInternet(), timeoutMs: 45_000, ...options, urls: [url], only });
  const [first] = report.pages;
  assert.ok(first);
  const { normal, visits } = first;
  const summary = [
    `you: ${normal.ok ? `${normal.words} words, tried ${normal.tried.map((t) => `"${t.name}"`).join(', ') || 'nothing'}` : normal.problem}`,
    ...visits.map((v) => `${v.id}: ${v.verdict}, ${v.headline} [${v.findings.map((f) => f.rule).join(', ')}]`),
  ].join('\n');
  return { report, page: first, summary };
}

/** A page with a heading, enough text and whatever the test is about. */
export const shop = (content: string, head = ''): string =>
  page(`<main><h1>The corner bakery</h1><p>${WORDS}</p>\n${content}\n</main>`, { title: 'Corner bakery', head });

/** Answers for a server that belongs to somebody else: anything goes, from anywhere. */
export function elsewhere(request: Received): Reply {
  const [type, body] = request.path.endsWith('.js')
    ? ['text/javascript', 'window.elsewhere = true;']
    : request.path.endsWith('.png')
      ? ['image/gif', Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')]
      : ['text/html; charset=utf-8', shop('<p>This page belongs to somebody else.</p>')];
  return { headers: { 'content-type': type, 'access-control-allow-origin': '*' }, body };
}

/** The request as one line, so a failed assertion shows what arrived. */
export const line = ({ method, path }: Pick<Received, 'method' | 'path'>): string => `${method} ${path}`;
