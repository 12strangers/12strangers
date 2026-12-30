/**
 * Nobody may be blamed for something that has nothing to do with their
 * situation. Every test here is a page that once got somebody accused.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { page, type Reply, type Route, visit } from '../helpers/site.ts';

const REVIEWS = `<h2>What people say</h2>
<p>We came for one night and stayed for four, because the kitchen would not let us leave hungry.</p>
<p>The room has no television. By the second evening we had stopped looking for it.</p>
<p>Ask for the bicycle with the basket and ride to the lighthouse before breakfast.</p>`;

/** A guest house whose reviews come from its own server. */
function guestHouse(reviews: (count: number) => Reply | string): Record<string, Route> {
  let asked = 0;
  return {
    '/': page(`<main><h1>Four rooms by the sea</h1><p>Breakfast is at eight, or whenever you wake up.</p>
<section id="reviews"></section></main>
<script>
  fetch('/reviews').then((r) => (r.ok ? r.text() : '<p>Please slow down.</p>')).then((html) => {
    document.getElementById('reviews').innerHTML = html;
  });
</script>`),
    '/reviews': () => reviews(++asked),
  };
}

const TOO_MANY: Reply = { status: 429, body: 'Too many requests' };

/** A game in the browser. The start button says "Joining…" until the next screen is there, which has only a few words. */
const party = (parts: { stage?: Reply; seat?: Route }): Record<string, Route> => ({
  '/': page(`<main id="app"><h1>A party in your browser</h1>
<p>Put on your headphones, pick a hat and dance with whoever is awake. Nobody sees your kitchen, and nobody minds how you move.</p>
<p>The lights go on every evening at eight and stay on until the last one leaves.</p>
<button type="button" id="join">Join the party</button>
<button type="button" id="who">Who plays tonight?</button><p id="answer"></p></main>
<script>
  document.getElementById('join').onclick = async ({ currentTarget }) => {
    currentTarget.textContent = 'Joining…';
    const [{ enter }] = await Promise.all([import('/stage.js'), fetch('/seat')]);
    enter(document.getElementById('app'));
  };
  document.getElementById('who').onclick = () => {
    document.getElementById('answer').textContent = 'Tonight our neighbor plays his records, backwards if you ask nicely.';
  };
</script>`),
  '/stage.js': {
    body: `export const enter = (app) => { app.innerHTML = '<p>Getting the stage ready…</p>'; };`,
    ...parts.stage,
  },
  '/seat': parts.seat ?? 'Row 4',
});

describe('fairness', { concurrency: 5 }, () => {
  it('comes back later when the site asks for a break', async () => {
    // Both normal visitors get their answer, and the stranger is one too many.
    const result = await visit(
      ['night-owl'],
      guestHouse((n) => (n === 3 ? TOO_MANY : REVIEWS)),
    );
    assert.equal(result.of('night-owl').verdict, 'got-in', result.summary);
    assert.deepEqual(result.rules('night-owl'), [], result.summary);
  });

  it('says that it does not know when the site keeps refusing', async () => {
    const result = await visit(
      ['night-owl'],
      guestHouse((n) => (n > 2 ? TOO_MANY : REVIEWS)),
    );
    assert.equal(result.of('night-owl').verdict, 'unsure', result.summary);
    assert.match(result.of('night-owl').headline, /^We couldn't tell: the site answered "too many requests"/);
    assert.deepEqual(result.rules('night-owl'), [], result.summary);
  });

  it('does not take a refusal for an empty page', async () => {
    let asked = 0;
    const home = page(`<main><h1>Four rooms by the sea</h1>${REVIEWS}</main>`);
    const result = await visit(['night-owl'], {
      '/': () => (++asked > 2 ? { status: 403, body: page('<h1>Forbidden</h1>') } : home),
    });
    assert.equal(result.of('night-owl').verdict, 'unsure', result.summary);
    assert.match(result.of('night-owl').headline, /refused this visit \(HTTP 403\)/);
  });

  it('does not judge the speed of a development server', async () => {
    const result = await visit(['old-phone'], {
      '/': page(`<main><h1>Four rooms by the sea</h1>${REVIEWS}</main>`, {
        head: '<script type="module" src="/@vite/client"></script><script src="/src/main.js"></script>',
      }),
      '/@vite/client': { headers: { 'content-type': 'text/javascript' }, body: '' },
      '/src/main.js': `/* ${'x'.repeat(1_800_000)} */`,
    });
    assert.equal(result.of('old-phone').verdict, 'unsure', result.summary);
    assert.match(result.of('old-phone').headline, /development server \(Vite\)/);
  });

  it('leaves out what is already chosen', async () => {
    const result = await visit(['night-owl'], {
      '/': page(`<main><h1>Four rooms by the sea</h1><p>Every room has a window that opens and a door that closes.</p>
<div role="tablist"><button role="tab" aria-selected="true" id="a">Rooms</button><button role="tab" aria-selected="false" id="b">Prices</button></div>
<p id="panel">Two of the rooms look at the water.</p></main>
<script>
  const texts = { a: 'Two of the rooms look at the water.', b: 'A night costs eighty, with breakfast.' };
  for (const tab of document.querySelectorAll('[role=tab]'))
    tab.onclick = () => {
      for (const other of document.querySelectorAll('[role=tab]')) other.setAttribute('aria-selected', String(other === tab));
      document.getElementById('panel').textContent = texts[tab.id];
    };
</script>`),
    });
    assert.deepEqual(
      result.page.normal.tried.map((target) => target.name),
      ['Prices'],
      result.summary,
    );
    assert.deepEqual(result.rules('night-owl'), [], result.summary);
  });

  it('accepts a button that has nothing left to show', async () => {
    // For people who asked for less motion, everything is unfolded from the start.
    const result = await visit(['calm-one'], {
      '/': page(`<main><h1>Four rooms by the sea</h1><p>Most questions come up before the first cup of coffee.</p>
<button type="button" id="ask">When is breakfast?</button><p id="answer" hidden>At eight, or whenever you wake up.</p></main>
<script>
  const answer = document.getElementById('answer');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) answer.hidden = false;
  else document.getElementById('ask').onclick = () => { answer.hidden = false; };
</script>`),
    });
    assert.equal(result.page.normal.tried.length, 1, result.summary);
    assert.deepEqual(result.rules('calm-one'), [], result.summary);
  });

  it('knows a table with a sticky column, and a game that fills the window, from a bar', async () => {
    const rows = Array.from({ length: 60 }, (_, i) => `<tr><th>Room ${i + 1}</th><td>free</td><td>eighty</td></tr>`);
    const [table, game] = await Promise.all([
      visit(['magnifier'], {
        '/': page(`<h1>Rooms</h1><table>${rows.join('')}</table>`, {
          head: '<style>th { position: sticky; left: 0; background: #fff; width: 180px; height: 60px; text-align: left; }</style>',
        }),
      }),
      visit(['magnifier'], {
        '/': page(
          `<canvas width="1280" height="800"></canvas><h1>Sail to the lighthouse</h1><p>Use the arrow keys.</p>
<script>const c = document.querySelector('canvas').getContext('2d'); c.fillStyle = '#246'; c.fillRect(0, 0, 1280, 800);</script>`,
          {
            head: '<style>canvas { position: fixed; inset: 0; width: 100%; height: 100%; }</style>',
          },
        ),
      }),
    ]);
    assert.deepEqual(table.rules('magnifier'), [], table.summary);
    assert.deepEqual(game.rules('magnifier'), [], game.summary);
  });

  it('only mentions a video that people can pause themselves', async () => {
    const result = await visit(['calm-one'], {
      '/': page(`<main><h1>Four rooms by the sea</h1><p>This is the view from the kitchen on an ordinary morning.</p>
<video autoplay muted controls playsinline width="640" height="360"></video></main>
<script>
  const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 360 });
  const pen = canvas.getContext('2d');
  setInterval(() => { pen.fillStyle = 'hsl(' + (performance.now() / 20) % 360 + ' 60% 50%)'; pen.fillRect(0, 0, 640, 360); }, 40);
  document.querySelector('video').srcObject = canvas.captureStream(25);
</script>`),
    });
    assert.equal(result.finding('calm-one', 'keeps-moving').severity, 'note');
    assert.equal(result.of('calm-one').verdict, 'got-in', result.summary);
  });

  it('stays with a page that sends everybody on to another address', async () => {
    const result = await visit(['night-owl', 'tabber'], {
      '/': page('<p>One moment.</p>', { head: '<meta http-equiv="refresh" content="0; url=/en/">' }),
      '/en/': page(`<main><h1>Four rooms by the sea</h1>${REVIEWS}
<button type="button" id="map">Show the way</button> <button type="button" id="call">Show the number</button><p id="out"></p></main>
<script>
  const out = document.getElementById('out');
  document.getElementById('map').onclick = () => { history.pushState({}, '', '/en/map'); out.textContent = 'Past the church, then left.'; };
  document.getElementById('call').onclick = () => { out.textContent = 'Ring twice, we are in the garden.'; };
</script>`),
      '/en/map': page('<p>There is nothing here.</p>'),
    });
    assert.deepEqual(
      result.page.normal.tried.map((target) => target.name),
      ['Show the way', 'Show the number'],
      result.summary,
    );
    for (const id of ['night-owl', 'tabber']) assert.deepEqual(result.rules(id), [], result.summary);
  });

  it('follows the focus on a page that scrolls slowly', async () => {
    const rooms = Array.from(
      { length: 25 },
      (_, i) =>
        `<h2>Room ${i + 1}</h2><p style="margin-bottom: 500px">It has a window. <a href="/${i}">See room ${i + 1}</a></p>`,
    );
    const result = await visit(['tabber'], {
      '/': page(`<h1>Many rooms by the sea</h1>${rooms.join('')}`, {
        head: '<style>html { scroll-behavior: smooth; } a:focus { outline: 3px solid #05c; }</style>',
      }),
    });
    assert.deepEqual(result.rules('tabber'), [], result.summary);
  });

  it('reads a long answer to the end, and a label that only grows', async () => {
    const long =
      'The boat leaves when everybody is on board, and not a minute earlier, because the captain has once left his own wife on the pier and still hears about it, every year, on the first Sunday after Easter, from her and from her sister.';
    const result = await visit(['translator', 'night-owl', 'tabber'], {
      '/': page(`<main><h1>To the island</h1><p>Four times a day, and in good weather once more in the evening.</p>
<button type="button" id="when">When does it leave?</button><p id="answer"></p>
<button type="button" id="more"><span>More</span></button></main>
<script>
  const answer = document.getElementById('answer');
  document.getElementById('when').onclick = () => { answer.innerHTML = '<span>${long}</span>'; };
  // The old label is the beginning of the new one.
  document.getElementById('more').onclick = () => { document.querySelector('#more span').textContent = 'More tomorrow'; };
</script>`),
    });
    assert.deepEqual(
      result.page.normal.tried.map((target) => target.name),
      ['When does it leave?', 'More'],
      result.summary,
    );
    for (const { id, findings } of result.page.visits) assert.deepEqual(findings, [], `${id}\n${result.summary}`);
  });

  it('waits with everybody for the next screen of an app', async () => {
    // The first normal visitor downloads that screen. All others get it from the shelf, without waiting.
    const result = await visit(['translator', 'blocker', 'calm-one'], party({ stage: { delayMs: 2500 } }));
    assert.deepEqual(
      result.page.normal.tried.map((target) => target.name),
      ['Join the party', 'Who plays tonight?'],
      result.summary,
    );
    for (const { id, findings } of result.page.visits) assert.deepEqual(findings, [], `${id}\n${result.summary}`);
  });

  it('does not blame those who get further than the normal visitors', async () => {
    let asked = 0;
    const seat = (): Reply => ({ body: 'Row 4', delayMs: ++asked > 2 ? 0 : 5000 });
    const result = await visit(['translator', 'blocker', 'calm-one'], party({ seat }));
    assert.equal(result.page.normal.tried.length, 2, result.summary);
    for (const { id, findings } of result.page.visits) assert.deepEqual(findings, [], `${id}\n${result.summary}`);
  });

  it('does not take a cookie banner that nobody answers for a part of the page', async () => {
    // A script puts it there, so an assistant never gets it. And it goes away after a "no".
    const result = await visit(
      ['decliner', 'assistant', 'calm-one'],
      {
        '/': page(
          `<main><h1>Four rooms by the sea</h1><p>Breakfast is at eight, or whenever you wake up. Ask for the bicycle with the basket.</p></main>
<script>
  if (!localStorage.answer) {
    document.body.insertAdjacentHTML('beforeend', '<div class="cookie-banner"><p>May we count our visitors with cookies? It helps us to find out which of the four rooms people look at most.</p><button type="button">Reject</button> <button type="button">Accept</button></div>');
    for (const button of document.querySelectorAll('.cookie-banner button'))
      button.onclick = () => {
        localStorage.answer = button.textContent;
        document.querySelector('.cookie-banner').remove();
      };
  }
</script>`,
          {
            head: '<style>.cookie-banner { position: fixed; inset: auto 0 0; padding: 16px; background: #fff }</style>',
          },
        ),
      },
      { consent: 'ignore' },
    );
    assert.equal(result.page.normal.words, 21, result.summary);
    for (const { id, findings } of result.page.visits) assert.deepEqual(findings, [], `${id}\n${result.summary}`);
  });

  it('knows a slogan that changes every few seconds from the effect of a click', async () => {
    const result = await visit(['translator', 'listener', 'old-phone', 'calm-one'], {
      '/': page(`<header><button type="button" id="logo">Four rooms</button></header>
<main><h1>Four rooms by the sea</h1><p>Every room has a window that opens and a door that closes.</p><p id="guest">“We forgot what day it was.” Ada</p></main>
<script>
  const guests = ['“The soup alone was worth the train.” Lin', '“Our dog did not want to leave.” Sam', '“We came back in May.” Noor', '“Quiet, apart from the gulls.” Jo'];
  let next = 0;
  setInterval(() => { document.getElementById('guest').textContent = guests[next++ % guests.length]; }, 2600);
  // Whoever is on the start page already stays there.
  document.getElementById('logo').onclick = () => scrollTo(0, 0);
</script>`),
    });
    assert.deepEqual(result.page.normal.tried, [], result.summary);
    for (const { id, findings } of result.page.visits) assert.deepEqual(findings, [], `${id}\n${result.summary}`);
  });

  it('can press a button that never stands still', async () => {
    const result = await visit(['translator', 'tabber', 'firewalled'], {
      '/': page(
        `<main><h1>Four rooms by the sea</h1><p>Every room has a window that opens and a door that closes.</p>
<button type="button" id="ask" aria-expanded="false">Is a room free tonight?</button><p id="answer" hidden>The one under the roof, if you like stairs.</p></main>
<script>
  document.getElementById('ask').onclick = (event) => {
    document.getElementById('answer').hidden = false;
    event.currentTarget.setAttribute('aria-expanded', 'true');
  };
</script>`,
        {
          head: '<style>#ask { animation: breathe 900ms ease-in-out infinite alternate } @keyframes breathe { to { transform: translateY(-14px) scale(1.12) } }</style>',
        },
      ),
    });
    assert.equal(result.page.normal.tried.length, 1, result.summary);
    for (const { id, findings } of result.page.visits) assert.deepEqual(findings, [], `${id}\n${result.summary}`);
  });
});
