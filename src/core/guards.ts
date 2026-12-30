/** The rules for everything that leaves the browser, the same for every visitor. */

import type { BrowserContext, Page, Request } from 'playwright-core';
import type { Outside } from './background.ts';
import { isLocal } from './local.ts';
import { type Lock, writeTo } from './lock.ts';
import type { SharedFiles } from './shared-files.ts';
import type { VisitOptions } from './types.ts';

export interface GuardSetup {
  context: BrowserContext;
  page: Page;
  options: VisitOptions;
  lock: Lock;
  outside: Outside;
  /** Copies of files that are the same for everybody. */
  files?: SharedFiles | undefined;
}

const SAFE_METHOD = /^(GET|HEAD|OPTIONS)$/;

/** These say what a request does, for servers that have one address for everything. */
const ACTION = /action|method/i;

function nameOf(request: Request, { origin, pathname, search }: URL): string {
  const headers = request.headers();
  const actions = Object.keys(headers).filter((name) => ACTION.test(name));
  // Forms are cut into pieces with a line that is different every time.
  const line = /boundary=([\w-]+)/.exec(headers['content-type'] ?? '')?.[1];
  const body = request.postDataBuffer();
  const said = line && body ? body.toString('latin1').replaceAll(line, '') : body;
  return writeTo(`${request.method()} ${origin}${pathname}`, search, said, ...actions.map((name) => headers[name]));
}

/** Strangers add their own routes later, and Playwright asks the newest route first. */
export async function guardRequests({ context, page, options, lock, outside, files }: GuardSetup): Promise<void> {
  await context.route('**/*', async (route, request) => {
    try {
      const target = new URL(request.url());
      // Stopping a form with anything but "aborted" would put an error page in place of the page.
      if (!SAFE_METHOD.test(request.method()) && !lock.mayWrite(nameOf(request, target)))
        return await route.abort(request.isNavigationRequest() ? 'aborted' : 'blockedbyclient');
      if (!lock.mayLeave() && request.isNavigationRequest() && request.frame() === page.mainFrame()) {
        outside.departures++;
        return await route.abort('aborted');
      }
      if (options.fakeInternet && !isLocal(target.hostname)) {
        const answer = options.fakeInternet(target) ?? { status: 404, contentType: 'text/plain', body: '' };
        return await route.fulfill({
          status: answer.status,
          contentType: answer.contentType,
          body: answer.body,
          headers: { 'access-control-allow-origin': '*' },
        });
      }
      const shared = files?.find(request);
      if (shared) return await route.fulfill({ status: 200, headers: shared.headers, body: shared.body });
      return await route.continue();
    } catch {
      // The page was closed while the request was on its way.
    }
  });
}

/** A socket can write as well, so it falls silent while controls are being tried. It can still listen. */
export async function guardSockets({ context, options, lock }: GuardSetup): Promise<void> {
  await context.routeWebSocket(/.*/, (socket) => {
    // A page can reach the function behind this and hand it anything.
    const target = URL.parse(socket.url());
    if (!target || (options.fakeInternet && !isLocal(target.hostname))) return socket.close();
    const { origin, pathname } = target;
    const server = socket.connectToServer();
    socket.onMessage((message) => {
      if (lock.mayWrite(writeTo(`SOCKET ${origin}${pathname}`, message))) server.send(message);
    });
    return undefined;
  });
}

/**
 * Extra headers may hold secrets, so nobody but the tested site gets them. With
 * `route.continue({ headers })` they would follow a redirect to any other site.
 * Here the browser asks again before every hop, and only the site's own
 * addresses are asked about.
 */
export async function sendHeaders({ context, page, options: { headers } }: GuardSetup, origin: string): Promise<void> {
  if (Object.keys(headers).length === 0) return;
  const session = await context.newCDPSession(page);
  const names = new Set(Object.keys(headers).map((name) => name.toLowerCase()));
  session.on('Fetch.requestPaused', ({ requestId, request }) => {
    const kept = Object.entries(request.headers).filter(([name]) => !names.has(name.toLowerCase()));
    const all = [...kept, ...Object.entries(headers)].map(([name, value]) => ({ name, value }));
    const own = new URL(request.url).origin === origin;
    session.send('Fetch.continueRequest', own ? { requestId, headers: all } : { requestId }).catch(() => undefined);
  });
  await session.send('Fetch.enable', { patterns: [{ urlPattern: `${origin}/*` }] });
}
