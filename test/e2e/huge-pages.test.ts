/**
 * Pages that are too much: too many elements, too much text, too deep, too hungry. And
 * browser tabs that crash, which is what happens to people on such pages. A visit that
 * ends like this proves nothing about the visitor, so nobody may be blamed for it.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { StrangerDefinition, Visit } from '../../src/core/types.ts';
import { type Sent, send, shop } from '../helpers/send.ts';
import { startSite } from '../helpers/site.ts';

const BUTTON = `<p id="log">Nothing yet</p>
<button type="button" onclick="document.getElementById('log').textContent = 'We open at seven'">Opening hours</button>`;

async function visit(content: string, only = ['blocker'], plusOnes: StrangerDefinition[] = []): Promise<Sent> {
  const site = await startSite({ '/': shop(content) });
  try {
    return await send(site.url, only, { timeoutMs: 80_000, plusOnes });
  } finally {
    await site.close();
  }
}

function assertGotIn({ page, summary }: Sent): void {
  assert.equal(page.normal.ok, true, summary);
  assert.deepEqual(
    page.normal.tried.map((control) => control.name),
    ['Opening hours'],
    summary,
  );
  assert.deepEqual(
    page.visits.map((v) => v.verdict),
    page.visits.map(() => 'got-in'),
    summary,
  );
}

/** Too slow is an honest answer. "Turned away" is not, because the page works. */
function assertHonest(sent: Sent): void {
  const { normal, visits } = sent.page;
  if (normal.ok)
    assert.deepEqual(
      visits.filter((v) => !/^(got-in|unsure)$/.test(v.verdict)),
      [],
      sent.summary,
    );
  else assert.match(normal.problem ?? '', /took too long to answer|ran out of time|browser closed the page/);
}

describe('a page that is too much', { concurrency: 3 }, () => {
  it('can have two hundred thousand elements', async () => {
    const many = `<div id="far"></div><script>
      let html = '';
      for (let i = 0; i < 200000; i++) html += '<i></i>';
      document.getElementById('far').innerHTML = html;
    </script>`;
    assertGotIn(await visit(BUTTON + many));
  });

  it('can have a list with ten thousand lines', async () => {
    // Finding out where each line stands once took longer the more neighbours it had, until nothing was left of the time.
    const list = `<div id="far"></div><script>
      let html = '';
      for (let i = 0; i < 10000; i++) html += '<p>Loaf <b>' + i + '</b></p>';
      document.getElementById('far').innerHTML = html;
    </script>`;
    assertGotIn(await visit(BUTTON + list));
  });

  it('can be three thousand levels deep', async () => {
    const levels = 3000;
    assertGotIn(await visit(`${BUTTON}${'<div>'.repeat(levels)}<p>Down here is bread.</p>${'</div>'.repeat(levels)}`));
  });

  it('can have twenty megabytes of text, and the report stays small', async () => {
    const sent = await visit(`${BUTTON}<p>${'bread and butter '.repeat(1_200_000)}</p>`);
    assertHonest(sent);
    assert.ok(JSON.stringify(sent.report).length < 100_000);
  });

  it('can fill a good part of the memory', async () => {
    // 300 MB: a lot for a page, and harmless for the computer that runs this test.
    const hungry = `<script>window.keep = []; for (let i = 0; i < 30; i++) keep.push(new Uint8Array(10_000_000).fill(i));</script>`;
    assertGotIn(await visit(BUTTON + hungry));
  });
});

describe('a tab that crashes', { concurrency: 2 }, () => {
  const crash = async (visit: Visit): Promise<void> => {
    const cdp = await visit.cdp();
    const crashed = new Promise((resolve) => visit.page.once('crash', resolve));
    // There is no answer, because nobody is left to give one.
    cdp.send('Page.crash').catch(() => undefined);
    await crashed;
  };
  // On the computers of GitHub nobody is told about a crash within a minute, and the visit runs out of time first.
  // That is just as honest: nobody gets the blame.
  const said = process.env['GITHUB_ACTIONS']
    ? /the browser closed the page|ran out of time|took too long to answer/
    : /the browser closed the page/;
  const unlucky = { name: 'The Unlucky', line: 'Their tab crashes.', why: 'A test.', welcome: 'It did not crash.' };

  it('is not the fault of the page when it happens to one stranger', async () => {
    const stranger: StrangerDefinition = { ...unlucky, id: 'unlucky', afterLoad: crash };
    const { page, report, summary } = await visit(BUTTON, ['blocker', 'unlucky'], [stranger]);
    const [blocker, other] = page.visits;
    assert.equal(blocker?.verdict, 'got-in', summary);
    assert.equal(other?.verdict, 'unsure', summary);
    assert.match(other?.headline ?? '', said);
    assert.deepEqual(other?.findings, []);
    assert.deepEqual([report.totals.gotIn, report.totals.unsure, report.totals.turnedAway], [1, 1, 0]);
  });

  it('means that nobody could test the page when it happens to a normal visitor', async () => {
    const stranger: StrangerDefinition = { ...unlucky, id: 'unlucky', measure: crash };
    const { page, summary } = await visit(BUTTON, ['blocker', 'unlucky'], [stranger]);
    assert.equal(page.normal.ok, false, summary);
    assert.match(page.normal.problem ?? '', said);
    assert.deepEqual(page.visits, []);
  });
});
