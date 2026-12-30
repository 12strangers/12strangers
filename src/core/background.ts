/** What happens behind a page while somebody looks at it: requests, errors, dialogs, downloads, new windows. */

import type { BrowserContext, Page, Request } from 'playwright-core';
import { cleanError, cleanText } from './redact.ts';
import type { RequestRecord, VisitLog } from './types.ts';

/** Things that happen outside the document and still count as "something happened". */
export interface Outside {
  popups: number;
  dialogs: number;
  downloads: number;
  departures: number;
}

export interface Background {
  readonly log: VisitLog;
  readonly outside: Outside;
  /** Requests that are still on their way. */
  readonly waiting: ReadonlySet<Request>;
}

/** Without these the page is not finished. */
const PARTS = new Set(['document', 'script', 'stylesheet']);
/** These usually bring content, but some of them stay open forever. */
const DATA = new Set(['fetch', 'xhr']);
const MOST_REQUESTS = 5000;
const MOST_MESSAGES = 200;

export const isPartOfThePage = (request: Request): boolean => PARTS.has(request.resourceType());

export function listen(context: BrowserContext, page: Page): Background {
  const started = Date.now();
  const log: VisitLog = { errors: [], consoleErrors: [], requests: [] };
  const outside: Outside = { popups: 0, dialogs: 0, downloads: 0, departures: 0 };
  const waiting = new Set<Request>();
  const records = new Map<Request, RequestRecord>();
  const keep = (list: string[], text: string): void => {
    if (text && list.length < MOST_MESSAGES) list.push(text);
  };

  page.on('pageerror', (error) => keep(log.errors, cleanError(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') keep(log.consoleErrors, cleanText(message.text(), 400));
  });
  page.on('dialog', (dialog) => {
    // "Leave this page?" comes from the browser, and staying would stop every reload.
    const leaving = dialog.type() === 'beforeunload';
    if (!leaving) outside.dialogs++;
    (leaving ? dialog.accept() : dialog.dismiss()).catch(() => undefined);
  });
  page.on('download', (download) => {
    outside.downloads++;
    download.cancel().catch(() => undefined);
  });
  page.on('filechooser', () => {
    outside.popups++;
  });
  context.on('page', (other) => {
    if (other === page) return;
    outside.popups++;
    other.close().catch(() => undefined);
  });

  context.on('request', (request) => {
    if (isPartOfThePage(request) || DATA.has(request.resourceType())) waiting.add(request);
    if (log.requests.length >= MOST_REQUESTS) return;
    const record: RequestRecord = {
      url: request.url(),
      host: hostOf(request.url()),
      type: request.resourceType(),
      method: request.method(),
      at: Date.now() - started,
    };
    records.set(request, record);
    log.requests.push(record);
  });
  context.on('response', (response) => {
    const record = records.get(response.request());
    if (record) record.status = response.status();
  });
  context.on('requestfinished', (request) => waiting.delete(request));
  context.on('requestfailed', (request) => {
    waiting.delete(request);
    const record = records.get(request);
    if (record) record.failed = request.failure()?.errorText ?? 'failed';
  });
  return { log, outside, waiting };
}

function hostOf(address: string): string {
  try {
    return new URL(address).hostname;
  } catch {
    return '';
  }
}
