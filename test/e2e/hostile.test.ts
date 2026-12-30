/**
 * Pages that hang, ask without end, run away or never answer. Somebody who points the
 * tool at one of them has to get an answer in time, and an honest one: when nobody
 * could look at the page, nobody "got in" and nobody was "turned away".
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { RunOptions } from '../../src/core/types.ts';
import { drippingServer, type OddServer, rawServer } from '../helpers/odd-servers.ts';
import { browsersOf, survivors } from '../helpers/processes.ts';
import { line, type Sent, send, shop } from '../helpers/send.ts';
import { type Received, type Route, startSite } from '../helpers/site.ts';

/**
 * Every visit has its own limit, and there are two normal visitors. On top of that, a busy
 * computer can need half a minute to open and close a browser. This only finds real hangs.
 * What does not depend on the computer is how many visitors a server saw, so that is checked too.
 */
const longest = (limit: number): number => 2 * limit + 45_000;

interface Outcome extends Sent {
  took: number;
  requests: Received[];
}

async function visit(routes: Record<string, Route>, timeoutMs = 45_000, only = ['blocker']): Promise<Outcome> {
  const site = await startSite(routes);
  try {
    return { ...(await timed(site.url, { timeoutMs }, only)), requests: site.requests };
  } finally {
    await site.close();
  }
}

async function visitServer(server: OddServer, timeoutMs: number): Promise<Outcome> {
  try {
    return { ...(await timed(server.url, { timeoutMs }, ['blocker'])), requests: [] };
  } finally {
    await server.close();
  }
}

async function timed(url: string, options: Partial<RunOptions>, only: string[]): Promise<Sent & { took: number }> {
  const from = Date.now();
  const sent = await send(url, only, options);
  return { ...sent, took: Date.now() - from };
}

/** Nobody could look at the page. The report says why, in time, and accuses nobody. */
function assertUntested({ page, report, took, summary }: Outcome, reason: RegExp, limit: number): void {
  assert.equal(page.normal.ok, false, summary);
  assert.match(page.normal.problem ?? '', reason);
  assert.deepEqual(page.visits, [], summary);
  assert.equal(report.totals.gotIn + report.totals.turnedAway + report.totals.struggled, 0);
  assert.ok(took < longest(limit), `took ${took} ms with a limit of ${limit} ms`);
}

function assertGotIn({ page, summary }: Outcome, tried: string[]): void {
  assert.equal(page.normal.ok, true, summary);
  assert.deepEqual(page.normal.tried.map((control) => control.name).sort(), [...tried].sort(), summary);
  assert.deepEqual(
    page.visits.map((v) => v.verdict),
    page.visits.map(() => 'got-in'),
    summary,
  );
}

/** One control that works, and one that does what the test is about. */
const controls = (code: string): string => `<p id="log">Nothing yet</p>
<button type="button" class="hours" onclick="document.getElementById('log').textContent = 'We open at seven'">Opening hours</button>
<button type="button" class="menu" onclick="${code}">Show the menu</button>`;
const WORKS = `document.getElementById('log').textContent = 'Rye and wheat'`;
const BOTH = ['Opening hours', 'Show the menu'];
const TOO_LONG = /took too long to answer|ran out of time/;

describe('hostile pages', { concurrency: 3 }, () => {
  it('does not wait for a script that never ends', async () => {
    const limit = 12_000;
    const [atOnce, later] = await Promise.all([
      visit({ '/': shop('<script>while (true);</script>') }, limit),
      visit({ '/': shop('<script>setTimeout(() => { while (true); }, 1500);</script>') }, limit),
    ]);
    assertUntested(atOnce, TOO_LONG, limit);
    assertUntested(later, TOO_LONG, limit);
    // Nobody is sent after the first one, only to wait just as long.
    assert.deepEqual(atOnce.requests.map(line), ['GET /']);
  });

  it('says which button froze the page', async () => {
    const limit = 22_000;
    const [loop, questions] = await Promise.all([
      visit({ '/': shop(controls('while (true);')) }, limit),
      visit({ '/': shop(controls('while (true) alert(1);')) }, limit),
    ]);
    const reason = /^A normal visitor pressed "Show the menu", and then the (page took too long|visit ran out of time)/;
    assertUntested(loop, reason, limit);
    assertUntested(questions, reason, limit);
  });

  it('gives up on a page that never stops asking', async () => {
    const limit = 12_000;
    const outcome = await visit({ '/': shop('<script>while (true) alert("Hello");</script>') }, limit);
    assertUntested(outcome, TOO_LONG, limit);
    assert.deepEqual(outcome.requests.map(line), ['GET /']);
  });

  it('answers forty questions and goes on', async () => {
    const questions = `for (let i = 0; i < 20; i++) { alert('Hello ' + i); confirm('Really?'); } prompt('Your name?');`;
    assertGotIn(await visit({ '/': shop(`${controls(WORKS)}<script>${questions}</script>`) }), BOTH);
  });

  it('opens none of two hundred windows', async () => {
    const storm = `let n = 0; const t = setInterval(() => { window.open('/window'); if (++n >= 200) clearInterval(t); }, 5);`;
    const outcome = await visit({ '/': shop(`${controls(WORKS)}<script>${storm}</script>`), '/window': shop('') });
    assertGotIn(outcome, BOTH);
    assert.deepEqual(outcome.requests.filter((request) => request.path === '/window').map(line), []);
  });

  it('follows a page that moves on by itself, once', async () => {
    const outcome = await visit({
      '/': shop(`<script>setTimeout(() => { location.href = '/second'; }, 1000);</script>`),
      '/second': shop(controls(WORKS)),
    });
    assertGotIn(outcome, BOTH);
  });

  it('gives up on a page that never comes to rest', async () => {
    const limit = 20_000;
    const outcome = await visit(
      { '*': shop(`<script>setTimeout(() => { location.href = '/' + Math.random(); }, 700);</script>`) },
      limit,
    );
    // Which of the two it is depends on how often the page can move until the time is over.
    assertUntested(outcome, new RegExp(`keeps going to another page|${TOO_LONG.source}`), limit);
  });

  it('notices that a server sends everybody in circles', async () => {
    const outcome = await visit({ '*': { status: 302, headers: { location: '/again' } } }, 20_000);
    assertUntested(outcome, /redirects in circles/, 0);
  });

  it('does not wait for a server that never answers, or never ends', async () => {
    const limit = 12_000;
    const half = 'HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: 500000\r\n\r\n<h1>Half of a page';
    const [silent, slow, cut] = await Promise.all([
      visit({ '/': { delayMs: Number.POSITIVE_INFINITY } }, limit),
      visitServer(await drippingServer(shop(controls(WORKS)), 1000), limit),
      visitServer(await rawServer(half), limit),
    ]);
    assertUntested(silent, TOO_LONG, limit);
    assert.deepEqual(silent.requests.map(line), ['GET /']);
    assertUntested(slow, TOO_LONG, limit);
    // The server hung up in the middle. Whatever the browser makes of it, nobody may be blamed.
    assert.ok(cut.took < longest(limit) + limit, `took ${cut.took} ms`);
    assert.deepEqual(
      cut.page.visits.filter((v) => v.verdict === 'turned-away' || v.verdict === 'struggled'),
      [],
      cut.summary,
    );
  });

  it('is patient with a server that is only slow', async () => {
    assertGotIn(await visitServer(await drippingServer(shop(controls(WORKS)), 2), 60_000), BOTH);
  });
});

describe('after all of that', () => {
  it('leaves no browser behind', async () => {
    assert.deepEqual(await survivors(await browsersOf(process.pid)), []);
  });
});
