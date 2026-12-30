/**
 * Not everything with an address is a page. Whoever types the wrong one should read
 * what is really there. And what is a page, but an unusual one, should be visited like
 * any other: old formats, strict security headers, odd encodings.
 */

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { describe, it } from 'node:test';
import { run } from '../../src/core/run.ts';
import type { PageReport } from '../../src/core/types.ts';
import { drippingServer, type OddServer, rawServer, untrustedServer } from '../helpers/odd-servers.ts';
import { shop, WORDS } from '../helpers/send.ts';
import { fakeInternet, page, type Route, startSite } from '../helpers/site.ts';

const HTML = { 'content-type': 'text/html; charset=utf-8' };
const BUTTON = `<p id="log">Nothing yet</p><button type="button">Opening hours</button>`;
const PRESS = `document.querySelector('button').onclick = () => { document.getElementById('log').textContent = 'We open at seven'; };`;
const GOOD = shop(`${BUTTON}<script>${PRESS}</script>`);

/** Sends them to every site, one after the other, with a single browser. Returns what they saw, by name. */
async function visitAll<Name extends string>(
  sites: Record<Name, Record<string, Route> | Promise<OddServer>>,
  only: string[],
): Promise<Record<Name, PageReport>> {
  const names = Object.keys(sites) as Name[];
  const open = await Promise.all(
    names.map((name) => (sites[name] instanceof Promise ? sites[name] : startSite(sites[name]))),
  );
  try {
    const urls = open.map((site) => site.url);
    const { pages } = await run({ urls, only, timeoutMs: 45_000, fakeInternet: fakeInternet() });
    return Object.fromEntries(names.map((name, i) => [name, pages[i]])) as Record<Name, PageReport>;
  } finally {
    await Promise.all(open.map((site) => site.close()));
  }
}

/** An address where nobody listens. The port was free a moment ago. */
async function nobody(): Promise<OddServer> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as { port: number };
  await new Promise((resolve) => server.close(resolve));
  return { url: `http://127.0.0.1:${port}/`, close: async () => undefined };
}

describe('an address without a page', { concurrency: 2 }, () => {
  const picture = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
  const pdf = Buffer.from(
    '%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj ' +
      '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF',
  );
  const answers = (status: number, headers = {}): Record<string, Route> => ({
    '/': { status, headers: { ...HTML, ...headers }, body: page('<h1>Something else</h1>') },
  });
  const file = (type: string, body: string | Buffer, headers = {}): Record<string, Route> => ({
    '/': { headers: { 'content-type': type, ...headers }, body },
  });

  it('is explained by what the server said', async () => {
    const seen = await visitAll(
      {
        404: answers(404),
        403: answers(403),
        500: answers(500),
        204: { '/': { status: 204 } },
        password: answers(401, { 'www-authenticate': 'Basic realm="Bakers only"' }),
        certificate: untrustedServer((_, response) => response.end(GOOD)),
        'something else': rawServer('\u0000\u0001 220 this is a mail server\r\n\r\n'),
        'hangs up': rawServer(''),
        nobody: nobody(),
      },
      ['blocker'],
    );
    assertUntested(seen, {
      404: /no page at this address \(HTTP 404\)/,
      403: /does not let us in \(HTTP 403\)/,
      500: /HTTP 500/,
      204: /answered without a page/,
      password: /asks for a user name and a password/,
      certificate: /do not trust its certificate \(ERR_CERT_AUTHORITY_INVALID\)/,
      'something else': /not a web server/,
      'hangs up': /hung up without an answer/,
      nobody: /nobody answers there/,
    });
  });

  it('is explained by what is there instead', async () => {
    const seen = await visitAll(
      {
        pdf: file('application/pdf', pdf),
        picture: file('image/gif', picture),
        download: file('application/zip', 'PK', { 'content-disposition': 'attachment; filename="bread.zip"' }),
        text: file('text/plain', WORDS),
        json: file('application/json; charset=utf-8', JSON.stringify({ about: WORDS })),
        nothing: file('text/html', ''),
        frames: {
          '/': `<html><head><title>Old shop</title></head><frameset cols="30%,70%"><frame src="/a"><frame src="/b"></frameset></html>`,
          '/a': GOOD,
          '/b': GOOD,
        },
      },
      ['blocker'],
    );
    assertUntested(seen, {
      pdf: /a file at this address \(application\/pdf\), not a page/,
      picture: /a file at this address \(image\/gif\), not a page/,
      text: /a file at this address \(text\/plain\), not a page/,
      json: /a file at this address \(application\/json\), not a page/,
      download: /a download, not a page/,
      nothing: /was empty, even for a normal visitor/,
      frames: /nothing on this page but a frame\. Send everybody to http:\/\/127\.0\.0\.1:\d+\/a instead/,
    });
  });

  function assertUntested<Name extends string>(seen: Record<Name, PageReport>, reasons: Record<Name, RegExp>): void {
    for (const name of Object.keys(reasons) as Name[]) {
      const { normal, visits } = seen[name];
      assert.equal(normal.ok, false, name);
      assert.match(normal.problem ?? '', reasons[name], name);
      // A sentence for people, not the message of a library such as "page.goto: net::ERR_...".
      assert.doesNotMatch(normal.problem ?? '', /page\.\w|net::|Error:|\n/, name);
      assert.deepEqual(visits, [], name);
    }
  }
});

describe('an unusual page', { concurrency: 3 }, () => {
  const strict = `default-src 'none'; script-src 'self'; style-src 'self'; require-trusted-types-for 'script'; trusted-types 'none'`;
  const app = { headers: { 'content-type': 'text/javascript' }, body: PRESS };
  const withFile = shop(`${BUTTON}<script src="/app.js"></script>`);
  const noCharset = GOOD.replace(/<meta charset[^>]*>/i, '').replace('Corner bakery', 'Corner bäckerei');

  /** Everybody got in and found the one control, so the page really was looked at. */
  function assertVisited(seen: Record<string, PageReport>): void {
    for (const [name, { normal, visits }] of Object.entries(seen)) {
      assert.equal(normal.ok, true, `${name}: ${normal.problem}`);
      const controls = normal.tried.map((control) => control.name);
      assert.deepEqual(controls, ['Opening hours'], name);
      const verdicts = visits.map((v) => `${v.id}: ${v.verdict} ${v.verdict === 'got-in' ? '' : v.headline}`.trim());
      assert.deepEqual(verdicts, ['blocker: got-in', 'assistant: got-in'], name);
    }
  }
  const TWO = ['blocker', 'assistant'];

  it('can be behind strict security headers', async () => {
    const answer = (headers: Record<string, string>): Record<string, Route> => ({
      '/': { headers: { ...HTML, ...headers }, body: withFile },
      '/app.js': app,
    });
    assertVisited(
      await visitAll(
        {
          policy: answer({ 'content-security-policy': strict, 'x-frame-options': 'DENY' }),
          sandbox: answer({ 'content-security-policy': 'sandbox allow-scripts' }),
          isolated: answer({
            'cross-origin-opener-policy': 'same-origin',
            'cross-origin-embedder-policy': 'require-corp',
            'cross-origin-resource-policy': 'same-origin',
          }),
        },
        TWO,
      ),
    );
  });

  it('can be written in an old or unusual way', async () => {
    const xhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-strict.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en" lang="en"><head><title>Corner bakery</title></head>
<body><main><h1>The corner bakery</h1><p>${WORDS}</p>${BUTTON}</main><script src="/app.js"></script></body></html>`;
    const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(noCharset, 'utf16le')]);
    const seen = await visitAll(
      {
        xhtml: { '/': { headers: { 'content-type': 'application/xhtml+xml' }, body: xhtml }, '/app.js': app },
        utf16: { '/': { headers: { 'content-type': 'text/html' }, body: utf16 } },
        'no charset': { '/': { headers: { 'content-type': 'text/html' }, body: noCharset } },
        // Relative links lead to a host that does not exist. The page itself is fine.
        base: { '/': GOOD.replace('<title>', '<base href="https://cdn.other.test/"><title>') },
      },
      TWO,
    );
    assertVisited(seen);
    assert.equal(seen.utf16.title, 'Corner bäckerei');
  });

  it('can have a worker that answers in place of the server', async () => {
    const worker = `self.onfetch = (event) => event.respondWith(new Response('from the worker'));`;
    const register = `navigator.serviceWorker?.register('/sw.js').catch(() => undefined);`;
    assertVisited(
      await visitAll(
        {
          worker: {
            '/': shop(`${BUTTON}<script>${PRESS} ${register}</script>`),
            '/sw.js': { headers: { 'content-type': 'text/javascript' }, body: worker },
          },
          slow: drippingServer(GOOD, 1),
        },
        TWO,
      ),
    );
  });

  it('is never blamed for a mistake that stops the browser halfway', async () => {
    // Browsers show the text up to the mistake and a red box with the reason.
    const body = `<html xmlns="http://www.w3.org/1999/xhtml"><body><p>${WORDS}<br></p></body></html>`;
    const seen = await visitAll(
      { broken: { '/': { headers: { 'content-type': 'application/xhtml+xml' }, body } } },
      TWO,
    );
    const accused = seen.broken.visits.filter((v) => v.verdict === 'turned-away' || v.verdict === 'struggled');
    assert.deepEqual(accused, []);
  });
});
