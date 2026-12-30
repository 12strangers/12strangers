/**
 * A tiny website that lives in memory, and a fake internet around it.
 *
 *   const site = await startSite({
 *     '/': page('<main><h1>Hello</h1></main>'),            // text: served by file ending, HTML without one
 *     '/app.js': 'console.log("hi")',
 *     '/slow.css': { body: 'p{}', delayMs: 2000 },          // Infinity never answers
 *     '/gone': { status: 410, headers: { 'x-why': 'sold' } },
 *     '/api': async (request) => ({ body: request.body }),  // decide per request
 *     '*': { status: 503 },                                 // everything else, 404 when left out
 *   });
 *   site.url        // "http://127.0.0.1:53211/"
 *   site.requests   // everything it was asked for, oldest first
 *   await site.close();
 *
 *   const internet = fakeInternet({ 'www.googletagmanager.com': 'window.dataLayer = []' });
 *   await run({ urls: [site.url], fakeInternet: internet });
 *   internet.asked  // addresses outside this machine that somebody wanted
 *
 *   const result = await visit(['blocker'], { '/': page('…') });   // all of the above in one step
 *   result.finding('blocker', 'dead-control').severity
 *
 * Nothing here contacts the real internet. A host that nobody described answers 404.
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer, type IncomingHttpHeaders, type OutgoingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../../src/core/run.ts';
import type { FakeInternet, Finding, PageReport, RunOptions, VisitReport } from '../../src/core/types.ts';

/** One request as it reached the site. */
export interface Received {
  method: string;
  /** Without the query. */
  path: string;
  query: URLSearchParams;
  headers: IncomingHttpHeaders;
  body: string;
  /** `Date.now()` when it arrived. */
  at: number;
}

export interface Reply {
  /** Default: 200. */
  status?: number;
  /** A `content-type` here wins over the one that is guessed from the file ending. */
  headers?: OutgoingHttpHeaders;
  body?: string | Buffer;
  /** Waits before it answers. `Infinity` keeps the connection open and never answers. */
  delayMs?: number;
}

export type Route =
  string | Buffer | Reply | ((request: Received) => string | Buffer | Reply | Promise<string | Reply>);

export interface Site {
  /** Address of the front page, with a slash at the end. */
  url: string;
  requests: Received[];
  /** The `node:http` server, for the rare test that needs more, such as WebSocket upgrades. */
  server: Server;
  /** Drops open connections as well, so it never hangs. */
  close(): Promise<void>;
}

const TYPES: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
};

/** Serves these paths on 127.0.0.1 and a free port. */
export async function startSite(routes: Record<string, Route>): Promise<Site> {
  const requests: Received[] = [];
  const timers = new Set<NodeJS.Timeout>();
  const server = createServer((incoming, response) => {
    const chunks: Buffer[] = [];
    incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
    incoming.on('end', async () => {
      const { pathname, searchParams } = new URL(incoming.url ?? '/', 'http://site');
      const received: Received = {
        method: incoming.method ?? 'GET',
        path: pathname,
        query: searchParams,
        headers: incoming.headers,
        body: Buffer.concat(chunks).toString('utf8'),
        at: Date.now(),
      };
      requests.push(received);
      const route = Object.hasOwn(routes, pathname) ? routes[pathname] : routes['*'];
      const answer =
        typeof route === 'function' ? await route(received) : (route ?? { status: 404, body: 'Not found' });
      const reply: Reply = typeof answer === 'string' || Buffer.isBuffer(answer) ? { body: answer } : answer;
      const send = (): void => {
        const body = Buffer.from(reply.body ?? '');
        response.writeHead(reply.status ?? 200, {
          'content-type': TYPES[extname(pathname)] ?? 'text/html; charset=utf-8',
          'content-length': body.length,
          ...reply.headers,
        });
        response.end(incoming.method === 'HEAD' ? undefined : body);
      };
      const wait = reply.delayMs ?? 0;
      if (wait === Number.POSITIVE_INFINITY) return;
      if (wait > 0) timers.add(setTimeout(send, wait));
      else send();
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/`,
    requests,
    server,
    close: () =>
      new Promise((resolve) => {
        for (const timer of timers) clearTimeout(timer);
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

export interface PageParts {
  title?: string;
  /** Pass an empty string to leave the `lang` attribute out. */
  lang?: string;
  /** Goes into the head: styles, scripts, meta tags. */
  head?: string;
  /** More attributes for the html element, such as `dir="rtl"`. */
  html?: string;
  /** The viewport tag. Pass an empty string to leave it out. */
  viewport?: string;
}

/** Wraps the content of a body in a complete, well-behaved HTML document. */
export function page(body: string, parts: PageParts = {}): string {
  const {
    title = 'A test page',
    lang = 'en',
    head = '',
    html = '',
    viewport = 'width=device-width, initial-scale=1',
  } = parts;
  return `<!doctype html>
<html${lang ? ` lang="${lang}"` : ''}${html ? ` ${html}` : ''}>
<head>
<meta charset="utf-8">
${viewport ? `<meta name="viewport" content="${viewport}">` : ''}
<title>${title}</title>
${head}
</head>
<body>
${body}
</body>
</html>
`;
}

/** Answers of a third-party host. A plain string is a script. */
export type HostAnswer = string | { status?: number; contentType: string; body: string | Buffer };

/**
 * The internet as the tests see it. Keys are a host, or a host and the start of
 * a path ("www.google.com/recaptcha/"); the longest match wins.
 */
export function fakeInternet(hosts: Record<string, HostAnswer> = {}): FakeInternet & { asked: string[] } {
  const asked: string[] = [];
  const keys = Object.keys(hosts).sort((a, b) => b.length - a.length);
  const answer: FakeInternet = (url) => {
    asked.push(url.href);
    const key = keys.find((k) =>
      k.includes('/') ? `${url.hostname}${url.pathname}`.startsWith(k) : k === url.hostname,
    );
    const found = key === undefined ? undefined : hosts[key];
    if (found === undefined) return undefined;
    if (typeof found === 'string') return { status: 200, contentType: 'text/javascript; charset=utf-8', body: found };
    return { status: 200, ...found };
  };
  return Object.assign(answer, { asked });
}

export interface Result {
  page: PageReport;
  requests: Received[];
  of(id: string): VisitReport;
  /** The ids of the rules this stranger reported, worst first. */
  rules(id: string): string[];
  /** The finding of this rule. Fails the test and lists what was found when it is not there. */
  finding(id: string, rule: string): Finding;
  /** Everything that was found, for the message of a failed assertion. */
  summary: string;
}

/**
 * Serves these pages, sends these strangers to the front page and closes the
 * site again. Screenshots go to `test/.tmp` and are removed afterwards.
 */
export async function visit(
  only: string[],
  routes: Record<string, Route>,
  options: Omit<RunOptions, 'urls' | 'only'> = {},
): Promise<Result> {
  let result = await visitOnce(only, routes, options);
  // The Old Phone says when the computer has no time for it. Then it gets another chance, as people are told.
  for (let more = 2; more > 0 && result.summary.includes('this computer was too busy'); more--)
    result = await visitOnce(only, routes, options);
  return result;
}

async function visitOnce(
  only: string[],
  routes: Record<string, Route>,
  options: Omit<RunOptions, 'urls' | 'only'>,
): Promise<Result> {
  const scratch = fileURLToPath(new URL('../.tmp/', import.meta.url));
  mkdirSync(scratch, { recursive: true });
  const shotsDir = mkdtempSync(join(scratch, 'shots-'));
  const site = await startSite(routes);
  try {
    const report = await run({ fakeInternet: fakeInternet(), shotsDir, ...options, urls: [site.url], only });
    const [first] = report.pages;
    assert.ok(first);
    const summary = summarize(first);
    const of = (id: string): VisitReport => {
      const found = first.visits.find((v) => v.id === id);
      assert.ok(found, `"${id}" was not sent.\n${summary}`);
      return found;
    };
    return {
      page: first,
      requests: site.requests,
      of,
      rules: (id) => of(id).findings.map((f) => f.rule),
      finding(id, rule) {
        const found = of(id).findings.find((f) => f.rule === rule);
        assert.ok(found, `${id} did not report ${rule}.\n${summary}`);
        return found;
      },
      summary,
    };
  } finally {
    await site.close();
    rmSync(shotsDir, { recursive: true, force: true });
  }
}

function summarize({ normal, visits }: PageReport): string {
  const tried = normal.tried.map((t) => `"${t.name}"`).join(', ') || 'nothing';
  return [
    `normal: ${normal.ok ? `${normal.words} words, tried ${tried}` : normal.problem}`,
    ...visits.flatMap((v) => [
      `${v.id}: ${v.verdict}, ${v.headline}`,
      ...v.findings.map(
        (f) => `  ${f.severity} ${f.rule}: ${f.title} ${JSON.stringify([f.facts, f.targets.map((t) => t.selector)])}`,
      ),
    ]),
  ].join('\n');
}
