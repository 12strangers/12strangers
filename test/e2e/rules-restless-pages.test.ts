/**
 * Pages that are never the same twice. Two normal visitors already see different
 * things there, so no stranger may be blamed for a third version.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { STRANGERS } from '../../src/strangers/index.ts';
import { page, type Received, type Reply, type Result, visit } from '../helpers/site.ts';

const EVERYONE = STRANGERS.map((stranger) => stranger.id);

function nobodyComplains(result: Result): void {
  assert.equal(result.page.visits.length, 12);
  for (const { id, verdict, findings } of result.page.visits) {
    assert.deepEqual(
      findings.map((finding) => finding.rule),
      [],
      `${id} complains.\n${result.summary}`,
    );
    assert.equal(verdict, 'got-in', result.summary);
  }
}

const HOURS = `<button type="button" id="hours" aria-expanded="false">Show opening hours</button><p id="times" hidden>From sunrise until the last boat is in.</p>
<script>
  document.getElementById('hours').addEventListener('click', (event) => {
    const times = document.getElementById('times');
    times.hidden = !times.hidden;
    event.currentTarget.setAttribute('aria-expanded', String(!times.hidden));
  });
</script>`;

const TRIPS = [
  ['Seals before breakfast', 'They lie on the sandbank and look at you as if you had come to read the meter.'],
  ['Around the lighthouse', 'Two hours, one thermos, and a keeper who waves when he is in the mood.'],
  ['Night fishing', 'You catch little, but you hear a lot. The captain has never told the same story twice.'],
  ['To the island and back', 'There is one house, one goat and one bench. The bench has the better view.'],
  ['Fog, only with a pilot', 'You see nothing for an hour, and people book it again.'],
  ['The long way to the market', 'Leaves at five. Whoever carries the crates gets the first coffee.'],
  ['Storm watching', 'We stay on land for this one. It is still the most popular trip.'],
  ['Learn to tie knots', 'Eleven knots in one afternoon, and nine of them hold.'],
];

/** Every number gives words of its own, like posts that somebody really wrote. */
const SYLLABLES = 'ba lo mi ren tu ka sel vo dri pan ge fil no shu tar el om wic har zi'.split(' ');
function wordsFor(seed: number, count: number): string {
  let state = seed * 2654435761;
  const next = (): number => {
    state = (Math.imul(state ^ (state >>> 15), 2246822519) + 3266489917) >>> 0;
    return state % SYLLABLES.length;
  };
  return Array.from({ length: count }, () => Array.from({ length: 3 }, () => SYLLABLES[next()]).join('')).join(' ');
}
const post = (n: number): string =>
  `<article class="post"><h2>${wordsFor(n * 2, 4)}</h2><p>${wordsFor(n * 2 + 1, 26)}.</p></article>`;

/** The harbor page. The clock and the numbers change in the browser, the trips come from the server. */
const harbor = (trips: string[][]): string =>
  page(`<main><h1>The harbor right now</h1>
<p>It is <time id="clock"></time>. <span id="boats"></span> boats are out, and <b id="readers"></b> people are looking at this page.</p>
<p>The water has <span id="water"></span> degrees. The captain says that this is plenty.</p>
<h2>Tonight</h2><p>The harbor bar opens when the first boat is back. There is soup until the pot is empty.</p>
${HOURS}
<h2>You may also like</h2>${trips.map(([name, text]) => `<h3>${name}</h3><p>${text}</p>`).join('')}</main>
<script>
  const set = (id, value) => { document.getElementById(id).textContent = value; };
  set('boats', Math.floor(Math.random() * 40));
  set('water', (12 + Math.random() * 6).toFixed(1));
  const tick = () => { set('clock', new Date().toLocaleTimeString()); set('readers', 100 + Math.floor(Math.random() * 900)); };
  tick();
  setInterval(tick, 700);
</script>`);

const tripsFrom = (start: number): string[][] => [0, 1, 2].map((i) => TRIPS[(start + i) % TRIPS.length] ?? []);

describe('restless pages', { concurrency: 2 }, () => {
  it('blames nobody for a clock, live numbers and new suggestions', async () => {
    let visits = 0;
    // Everybody gets three other trips than the visitor before.
    const result = await visit(EVERYONE, { '/': () => harbor(tripsFrom(3 * visits++)) });
    assert.equal(result.page.normal.tried.length, 1, result.summary);
    nobodyComplains(result);
  });

  it('blames nobody when both normal visitors get the same suggestions by chance', async () => {
    let visits = 0;
    const result = await visit(EVERYONE, { '/': () => harbor(tripsFrom(++visits <= 2 ? 0 : 3 * visits)) });
    nobodyComplains(result);
  });

  it('blames nobody for a feed that is new on every load and never ends', async () => {
    let newest = 0;
    const posts = (count: number): string => Array.from({ length: count }, () => post(++newest)).join('');
    const result = await visit(EVERYONE, {
      '/': () =>
        page(
          `<main><h1>What people wrote today</h1>
<p>Short notes from everybody who has been at the harbor. We read them, we do not sort them, and we never know what comes next.</p>
${HOURS}<div id="feed">${posts(8)}</div><div id="more" style="height: 20px"></div></main>
<script>
  let busy = false;
  let pages = 0;
  const more = document.getElementById('more');
  const observer = new IntersectionObserver(async ([entry]) => {
    if (!entry.isIntersecting || busy || pages > 20) return;
    busy = true;
    pages++;
    const answer = await fetch('/older');
    document.getElementById('feed').insertAdjacentHTML('beforeend', await answer.text());
    busy = false;
    observer.unobserve(more);
    observer.observe(more);
  }, { rootMargin: '300px' });
  observer.observe(more);
</script>`,
          { head: '<style>.post { min-height: 120px }</style>' },
        ),
      '/older': (): Reply => ({ body: posts(8), delayMs: 30 + ((newest * 37) % 250) }),
    });
    nobodyComplains(result);
  });

  it('blames nobody for an experiment with two versions of the page', async () => {
    // The worst case: both normal visitors get the old version, and every stranger gets the new one.
    let visits = 0;
    const rest = `<h2>What it costs</h2><p>Twelve euros for the short trip and thirty for the long one. Children pay with a drawing.</p>${HOURS}`;
    const older = page(`<main><h1>Boat trips from the old harbor</h1>
<p>Our boats leave every morning. Choose a trip, bring a jacket, and be at the pier ten minutes early.</p>
<h2>Why people come back</h2><p>Because of the seals, the silence and the soup.</p>${rest}</main>`);
    const newer = page(`<main><h1>See the coast like a gull does</h1>
<p>Slowly, from the outside, and with something to eat. Pick a day and we keep a seat for you.</p>
<h2>Five hundred guests cannot be wrong</h2><p>Four of them got seasick, and three of those booked again.</p>${rest}</main>`);
    const result = await visit(EVERYONE, {
      '/': (_: Received) => (++visits <= 2 ? older : newer),
    });
    nobodyComplains(result);
  });
});
