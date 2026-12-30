/**
 * Scripts, styles, fonts and pictures are downloaded once and handed to
 * everybody who visits the same page. That is quicker, kinder to the server,
 * and it makes sure that all visitors really get the same site.
 *
 * The document itself and everything an app fetches always come from the
 * network, because they can be different for every visitor.
 */

import type { Request, Response } from 'playwright-core';

export interface SharedFile {
  headers: Record<string, string>;
  body: Buffer;
}

export interface SharedFiles {
  /** Keeps a copy when the file is the same for everybody. */
  keep(response: Response): void;
  find(request: Request): SharedFile | undefined;
  /** Waits until every copy has been made. */
  ready(): Promise<void>;
}

const SHAREABLE = new Set(['script', 'stylesheet', 'font', 'image']);
const MAX_FILE = 12_000_000;
const MAX_TOTAL = 150_000_000;
/** The body is already unpacked, and its length changes with that. */
const DROPPED = new Set(['content-encoding', 'content-length', 'transfer-encoding', 'connection', 'keep-alive']);

export function createSharedFiles(): SharedFiles {
  const files = new Map<string, SharedFile>();
  /** Files that came with a cookie. The copy in the browser's own cache no longer shows that. */
  const personal = new Set<string>();
  const work = new Set<Promise<void>>();
  let total = 0;

  return {
    keep(response) {
      const url = response.url();
      if (files.has(url) || personal.has(url) || !isTheSameForEverybody(response)) return;
      // Playwright leaves cookies out of `headers()`, so they have to be asked for.
      const job = Promise.all([response.body(), response.headerValue('set-cookie')])
        .then(([body, cookie]) => {
          if (cookie !== null) personal.add(url);
          if (personal.has(url) || body.length > MAX_FILE || total + body.length > MAX_TOTAL) return;
          total += body.length;
          const headers = Object.fromEntries(Object.entries(response.headers()).filter(([name]) => !DROPPED.has(name)));
          files.set(url, { headers, body });
        })
        .catch(() => undefined)
        .finally(() => work.delete(job));
      work.add(job);
    },
    find: (request) =>
      request.method() === 'GET' && SHAREABLE.has(request.resourceType()) ? files.get(request.url()) : undefined,
    async ready() {
      await Promise.all(work);
    },
  };
}

function isTheSameForEverybody(response: Response): boolean {
  const request = response.request();
  if (request.method() !== 'GET' || response.status() !== 200 || !SHAREABLE.has(request.resourceType())) return false;
  if (!/^https?:/.test(response.url())) return false;
  const headers = response.headers();
  if (/no-store|private/i.test(headers['cache-control'] ?? '')) return false;
  const vary = (headers['vary'] ?? '')
    .toLowerCase()
    .split(',')
    .map((name) => name.trim());
  return vary.every(
    (name) => name === '' || name === 'accept-encoding' || name === 'origin' || name.startsWith('access-control-'),
  );
}
