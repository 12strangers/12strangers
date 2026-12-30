import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Request, Response } from 'playwright-core';
import { createSharedFiles } from '../../src/core/shared-files.ts';

interface Parts {
  url?: string;
  type?: string;
  method?: string;
  status?: number;
  headers?: Record<string, string>;
  cookie?: string;
  body?: string | Buffer | Error;
}

const APP = 'https://bakery.example/app.js';

const requestFor = ({ url = APP, type = 'script', method = 'GET' }: Parts = {}): Request =>
  ({ url: () => url, method: () => method, resourceType: () => type }) as Request;

/** Like the real thing, `headers()` says nothing about cookies. Only the slower methods do. */
function answer(parts: Parts = {}): Response {
  const { url = APP, status = 200, headers = {}, cookie, body = 'console.log(1)' } = parts;
  const all = { 'content-type': 'text/javascript', ...headers, ...(cookie ? { 'set-cookie': cookie } : {}) };
  return {
    url: () => url,
    status: () => status,
    request: () => requestFor(parts),
    headers: () => ({ 'content-type': 'text/javascript', ...headers }),
    allHeaders: async () => all,
    headerValue: async (name: string) => new Map(Object.entries(all)).get(name.toLowerCase()) ?? null,
    body: async () => {
      if (body instanceof Error) throw body;
      return Buffer.from(body);
    },
  } as unknown as Response;
}

/** Whether the file is handed to the next visitor. */
async function isShared(parts: Parts): Promise<boolean> {
  const files = createSharedFiles();
  files.keep(answer(parts));
  await files.ready();
  return files.find(requestFor(parts)) !== undefined;
}

describe('shared files', () => {
  it('hands a script to the next visitor the way the server sent it', async () => {
    const files = createSharedFiles();
    files.keep(answer({ headers: { 'content-encoding': 'br', 'content-length': '9', etag: '"1"' }, body: 'hello()' }));
    assert.equal(files.find(requestFor()), undefined, 'not before the copy is complete');
    await files.ready();
    const file = files.find(requestFor());
    assert.equal(file?.body.toString(), 'hello()');
    // The copy is unpacked, so it must not claim to be packed.
    assert.deepEqual(file?.headers, { 'content-type': 'text/javascript', etag: '"1"' });
  });

  it('shares scripts, styles, fonts and pictures', async () => {
    for (const type of ['script', 'stylesheet', 'font', 'image']) assert.equal(await isShared({ type }), true, type);
  });

  it('never shares the page itself or what an app asks for', async () => {
    for (const type of ['document', 'fetch', 'xhr', 'eventsource', 'media', 'other'])
      assert.equal(await isShared({ type }), false, type);
  });

  it('does not share an answer that failed or that was sent by a form', async () => {
    for (const status of [204, 206, 301, 304, 404, 500])
      assert.equal(await isShared({ status }), false, String(status));
    assert.equal(await isShared({ method: 'POST' }), false);
    assert.equal(await isShared({ url: 'data:text/javascript,1' }), false);
  });

  it('does not share what was made for one visitor', async () => {
    assert.equal(await isShared({ cookie: 'session=1; Path=/' }), false, 'comes with a cookie');
    assert.equal(await isShared({ headers: { 'cache-control': 'No-Store' } }), false, 'no-store');
    assert.equal(await isShared({ headers: { 'cache-control': 'private, max-age=0' } }), false, 'private');
    for (const vary of ['*', 'Cookie', 'User-Agent', 'Accept-Encoding, Accept-Language'])
      assert.equal(await isShared({ headers: { vary } }), false, `Vary: ${vary}`);
  });

  it('remembers that a file came with a cookie, because the copy in the browser has none', async () => {
    const files = createSharedFiles();
    files.keep(answer({ cookie: 'session=1; Path=/' }));
    await files.ready();
    files.keep(answer());
    await files.ready();
    assert.equal(files.find(requestFor()), undefined);
  });

  it('does not mind headers that make no difference between two visitors', async () => {
    for (const vary of ['Accept-Encoding', 'Origin, Accept-Encoding', 'Access-Control-Request-Method', ''])
      assert.equal(await isShared({ headers: { vary } }), true, `Vary: ${vary}`);
    assert.equal(await isShared({ headers: { 'cache-control': 'public, max-age=31536000' } }), true);
  });

  it('only finds the same address, asked for in the same way', async () => {
    const files = createSharedFiles();
    files.keep(answer());
    await files.ready();
    assert.equal(files.find(requestFor({ url: `${APP}?v=2` })), undefined);
    assert.equal(files.find(requestFor({ method: 'HEAD' })), undefined);
    assert.equal(files.find(requestFor({ type: 'fetch' })), undefined);
  });

  it('keeps the first copy', async () => {
    const files = createSharedFiles();
    files.keep(answer({ body: 'first' }));
    await files.ready();
    files.keep(answer({ body: 'second' }));
    await files.ready();
    assert.equal(files.find(requestFor())?.body.toString(), 'first');
  });

  it('goes on when a file never arrives', async () => {
    const files = createSharedFiles();
    files.keep(answer({ body: new Error('Target page, context or browser has been closed') }));
    files.keep(answer({ url: 'https://bakery.example/other.js' }));
    await files.ready();
    assert.equal(files.find(requestFor()), undefined);
    assert.ok(files.find(requestFor({ url: 'https://bakery.example/other.js' })));
  });

  it('does not fill the memory with one huge file or with many large ones', async () => {
    assert.equal(await isShared({ body: Buffer.alloc(12_000_001) }), false);
    const files = createSharedFiles();
    const urls = Array.from({ length: 16 }, (_, i) => `https://bakery.example/${i}.jpg`);
    const large = Buffer.alloc(11_000_000);
    for (const url of urls) files.keep(answer({ url, type: 'image', body: large }));
    await files.ready();
    const kept = urls.filter((url) => files.find(requestFor({ url, type: 'image' })));
    assert.equal(kept.length, 13);
  });
});
