/** The Assistant reads what the server sends and runs no scripts. */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { page, visit } from '../helpers/site.ts';

const INTRO = `<h1>A hotel in an old lighthouse</h1>
<p>Six rooms, one staircase and 112 steps. The lamp was switched off in 1987, and the view has been open to guests ever since.</p>
<p>Breakfast comes up in a basket on a rope. You can hear the bell when it is on its way.</p>`;

const ROOMS = `<h2>The rooms</h2>
<h3>The keeper's room</h3><p>A round bed, because nothing else fits. The window looks at the harbor and at every ship that leaves it.</p>
<h3>The lamp room</h3><p>Glass on all sides. Bring something to cover your eyes, since the sun gets up before you do.</p>
<h2>Prices</h2><p>From 140 euros a night for two people, with breakfast and without an elevator.</p>`;

/** The rooms arrive from an API a moment after the page. */
const ROOMS_BY_SCRIPT = `<section id="rooms"></section>
<script type="module">
  const answer = await fetch('/api/rooms');
  document.getElementById('rooms').innerHTML = await answer.text();
</script>`;

const FAREWELL = `User-agent: OAI-SearchBot
User-agent: PerplexityBot
User-agent: Claude-User
User-agent: Claude-SearchBot
Disallow: /
`;

/** Keeps training crawlers and the back office out. That is no reason to say anything. */
const ORDINARY = `User-agent: GPTBot
User-agent: CCBot
Disallow: /

User-agent: *
Disallow: /admin
Allow: /
`;

const NOTE = `<h1>We are moving</h1>
<p>The shop is closed until the first of March. The cat has moved already, and it likes the new window.</p>`;

const REVEAL = `<style>.reveal { opacity: 0; transform: translateY(24px); transition: .6s } .reveal.seen { opacity: 1; transform: none }</style>`;

describe('The Assistant', { concurrency: 4 }, () => {
  it('gets nothing out of an app that builds everything in the browser', async () => {
    const result = await visit(['assistant'], {
      '/': page(`<header>Lamp</header><div id="root"></div><noscript>You need to enable JavaScript to run this app.</noscript>
<script>document.getElementById('root').innerHTML = ${JSON.stringify(INTRO + ROOMS)};</script>`),
    });
    assert.deepEqual(result.rules('assistant'), ['ai-sees-nothing'], result.summary);
    const finding = result.finding('assistant', 'ai-sees-nothing');
    assert.equal(finding.severity, 'blocker');
    assert.equal(result.of('assistant').verdict, 'turned-away');
    // "Lamp", and the nine words that ask for JavaScript.
    assert.match(finding.title, /^It got 10 of about 1\d\d words\.$/);
  });

  it('misses the part that a script brings, and reads that it is not welcome', async () => {
    const result = await visit(['assistant'], {
      '/': page(INTRO + ROOMS_BY_SCRIPT),
      '/api/rooms': ROOMS,
      '/robots.txt': FAREWELL,
    });
    assert.deepEqual(result.rules('assistant'), ['ai-misses-content', 'ai-not-welcome'], result.summary);

    const misses = result.finding('assistant', 'ai-misses-content');
    assert.equal(misses.severity, 'friction');
    assert.match(misses.title, /^[56]\d% of the text is not in the HTML your server sends\.$/);
    const missing = misses.facts.filter((fact) => fact.label === 'Missing').map((fact) => fact.value);
    assert.ok(missing.length > 0);
    assert.ok(missing.every((text) => !INTRO.includes(text)));

    const refused = result.finding('assistant', 'ai-not-welcome');
    assert.equal(refused.severity, 'note');
    assert.equal(refused.title, 'robots.txt asks all of them to stay out of this page.');
  });

  it('is happy when the text is there, however late the design shows it', async () => {
    const result = await visit(['assistant'], {
      // Fades in while people scroll, waits behind a tab, and gets a few extras from scripts.
      '/': page(
        `<div class="reveal">${INTRO}</div>
<div role="tablist" aria-label="About the hotel"><button role="tab" type="button" aria-selected="true" aria-controls="one" id="t1">Rooms</button> <button role="tab" type="button" aria-selected="false" aria-controls="two" id="t2">Directions</button></div>
<div role="tabpanel" id="one" aria-labelledby="t1"><div class="reveal">${ROOMS}</div></div>
<div role="tabpanel" id="two" aria-labelledby="t2" hidden><p>Follow the coast until the road ends. Then walk.</p></div>
<p id="weather"></p>
<script>
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) if (entry.isIntersecting) entry.target.classList.add('seen');
  });
  for (const el of document.querySelectorAll('.reveal')) observer.observe(el);
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  for (const tab of tabs)
    tab.onclick = () => {
      for (const other of tabs) {
        other.setAttribute('aria-selected', String(other === tab));
        document.getElementById(other.getAttribute('aria-controls')).hidden = other !== tab;
      }
    };
  document.getElementById('weather').textContent = 'Right now it is windy up here.';
</script>`,
        { head: REVEAL },
      ),
      '/robots.txt': ORDINARY,
    });
    assert.deepEqual(result.rules('assistant'), [], result.summary);
    assert.equal(result.of('assistant').verdict, 'got-in');
  });

  it('gets nothing out of a small page either, when a script writes all of it', async () => {
    const result = await visit(['assistant'], {
      '/': page(
        `<div id="root"></div><script>document.getElementById('root').innerHTML = ${JSON.stringify(NOTE)};</script>`,
      ),
    });
    assert.deepEqual(result.rules('assistant'), ['ai-sees-nothing'], result.summary);
    const finding = result.finding('assistant', 'ai-sees-nothing');
    // A few words are worth less than a whole page, so this is no reason to turn around.
    assert.equal(finding.severity, 'friction');
    assert.equal(finding.title, 'It asked for the page and got no text at all.');
    assert.equal(result.of('assistant').verdict, 'struggled');
  });

  it('is content with a small page that says something', async () => {
    const results = await Promise.all(
      [
        NOTE,
        // The heading is in the HTML. The rest comes from a script.
        `<h1>We are moving</h1><div id="root"></div><script>document.getElementById('root').innerHTML = ${JSON.stringify(NOTE.replace(/<h1>.*<\/h1>/, ''))};</script>`,
        // Too short to be worth a word about it.
        `<div id="root"></div><script>document.getElementById('root').innerHTML = '<h1>Back in March</h1>';</script>`,
      ].map((body) => visit(['assistant'], { '/': page(body) })),
    );
    for (const result of results) assert.deepEqual(result.rules('assistant'), [], result.summary);
  });
});
