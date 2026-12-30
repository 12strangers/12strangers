/**
 * The Translator reads the page in another language and from another time zone,
 * with a browser that swaps the text while the page runs.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { page, type Received, type Route, visit } from '../helpers/site.ts';

/** A shop for bicycle bells. With `repaired`, the four marked places are done properly. */
const shop = (repaired: boolean): Record<string, Route> => ({
  '/': page(
    `<header>
  <a href="/">Klingel</a>
  <nav><a class="tab" href="/delivery">Delivery times</a> <a class="tab" href="/about">About</a></nav>
</header>
<main>
  <h1>Bells that people hear</h1>
  <p>Every bell is turned from brass by two people in a shed behind the station, and tested on a street with real traffic.</p>
  <p id="basket">${repaired ? '<span>Your basket is empty</span>' : 'Your basket is empty'}</p>
  <button type="button" id="add">Add a brass bell</button>
  <h2>Your last order</h2>
  <p>It left the shed on <span id="left"></span>.</p>
  <p id="open">We open again on 12/29/2026, 8:00:00 AM.</p>
</main>
<script>
  // React holds on to the text node and changes its value. When the browser has put a
  // translation in its place, the new value goes to a node that nobody sees any more.
  const basket = document.getElementById('basket');
  const known = basket.firstChild;
  let bells = 0;
  document.getElementById('add').onclick = () => {
    bells++;
    const text = bells + (bells === 1 ? ' bell' : ' bells') + ' in your basket';
    ${repaired ? 'basket.firstElementChild.textContent = text;' : 'known.nodeValue = text;'}
  };

  // Reading back a date that was written for people only works in some languages.
  const sent = new Date('2026-12-18T09:00:00Z');
  const day = ${repaired ? 'sent' : 'new Date(sent.toLocaleDateString())'};
  document.getElementById('left').textContent = day.toDateString();

  // What a framework does when the text from the server is not what it would have written.
  const open = document.getElementById('open');
  const mine = 'We open again on ' + new Date('2026-12-29T08:00:00Z').toLocaleString(${repaired ? "'en-US', { timeZone: 'UTC' }" : ''}) + '.';
  if (open.textContent !== mine) {
    console.error("Hydration failed because the server rendered text didn't match the client. As a result this tree will be regenerated on the client.");
    open.textContent = mine;
  }
</script>`,
    {
      title: 'Klingel, brass bells',
      head: `<style>.tab { display: inline-block; ${repaired ? 'min-width: 100px;' : 'width: 100px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;'} }</style>`,
    },
  ),
});

/** A bar that stays in place. With longer words, its last button is not on the screen any more. */
const bar = (style: string): Record<string, Route> => ({
  '/': page(
    `<nav class="bar">${[
      'Everyday bells',
      'Bells for children',
      'Bells for bakers',
      'Repairs and polishing',
      'Letters from customers',
    ]
      .map((name) => `<a href="/bells">${name}</a>`)
      .join('')}<button type="button" id="hours">Opening hours</button></nav>
<main><h1>Bells that people hear</h1><p>Every bell is turned from brass by two people in a shed behind the station.</p><p id="times" hidden>We are here from eight to four.</p></main>
${HOURS}`,
    {
      head: `<style>
  .bar { position: fixed; inset: 0 0 auto; display: flex; gap: 56px; padding: 12px 20px; background: #fff; ${style} }
  .bar > * { flex: none; font: 20px/1.4 Arial, 'Liberation Sans', sans-serif }
  main { padding-top: 120px }
</style>`,
    },
  ),
});

const HOURS = `<script>
  document.getElementById('hours').onclick = (event) => {
    const times = document.getElementById('times');
    times.hidden = !times.hidden;
    event.currentTarget.setAttribute('aria-expanded', String(!times.hidden));
  };
</script>`;

/** A page that is ready for them: the server answers in the language that the browser asks for. */
const inTheirLanguage = (request: Received): string =>
  request.headers['accept-language']?.startsWith('bn')
    ? page(
        `<h1>নৌকা ভাড়া</h1><p>নদীর ধারে আমাদের বারোটি নৌকা আছে। সকালে এসে একটি নিয়ে যান, সন্ধ্যায় ফেরত দিন।</p>
<button type="button" id="hours" aria-expanded="false">সময়সূচি দেখুন</button><p id="times" hidden>প্রতিদিন সকাল আটটা থেকে।</p>${HOURS}`,
        { lang: 'bn' },
      )
    : page(
        `<h1>Boats for rent</h1><p>Twelve rowing boats wait by the river. Take one in the morning, bring it back before the sun goes down, and tell us what you saw.</p>
<p>Life jackets come in every size, and the ducks expect nothing from you.</p>
<button type="button" id="hours" aria-expanded="false">Show opening hours</button><p id="times" hidden>Every day from eight in the morning.</p>${HOURS}`,
      );

interface Hotel {
  /** Every text that comes and goes has an element of its own. */
  repaired?: boolean;
  /** What happens to the error after the part has been replaced by a message. */
  boundary?: string;
  /** Leaves out the button, so nothing is pressed. */
  quiet?: boolean;
  /** Runs in the browser, after the parts are known. */
  script: string;
}

/**
 * A hotel in a lighthouse, made with a framework. It remembers its pieces of text and later adds and
 * removes them one by one. The empty comments are how React keeps two texts next to each other apart.
 */
const hotel = ({ repaired = false, boundary = '', quiet = false, script }: Hotel): Record<string, Route> => {
  const pieces = (...texts: string[]): string =>
    repaired ? texts.map((text) => `<span>${text}</span>`).join('') : texts.join('<!-- -->');
  return {
    '/': page(`<main><h1>One night in the lighthouse</h1>
<p>The hotel has a single room at the very top, one hundred and twelve steps above the sea. Breakfast comes up in a basket on a rope.</p>
<section id="tonight"><h2>Tonight</h2><p id="state">${pieces('Nobody has asked yet. ', 'The lamp is cleaned at six.')}</p>
${quiet ? '' : '<button type="button" id="ask">Is the room free?</button>'}</section>
<section id="weather"><h2>At the window</h2><p id="wind">${pieces('Wind from the west. ', 'Bring a scarf.')}</p></section>
<h2>What to bring</h2><p>Warm socks, a book and somebody who likes silence. The light turns all night, but the shutters are good.</p></main>
<script>
  const partsOf = (id) => [...document.getElementById(id).childNodes].filter((node) => node.nodeType !== Node.COMMENT_NODE);
  const piece = (text) => ${repaired ? "Object.assign(document.createElement('span'), { textContent: text })" : 'document.createTextNode(text)'};
  const change = (id, known, text) => {
    const parent = document.getElementById(id);
    const fresh = piece(text);
    parent.removeChild(known[0]);
    parent.insertBefore(fresh, known[1]);
    known[0] = fresh;
  };
  // An error boundary: a mistake in one part only costs that part.
  const guarded = (part, work) => {
    try {
      work();
    } catch (error) {
      document.getElementById(part).innerHTML = '<p>Something went wrong here.</p>';
      ${boundary}
    }
  };
  const state = partsOf('state');
  const wind = partsOf('wind');
  const ask = document.getElementById('ask');
  ${script}
</script>`),
  };
};

const ANSWER = "ask.onclick = () => guarded('tonight', () => change('state', state, 'The room is yours tonight. '));";
const LOST = /removeChild/;

describe('The Translator', { concurrency: 4 }, () => {
  it('cannot reach a button that longer words have pushed off the screen', async () => {
    const [stiff, soft] = await Promise.all([
      visit(['translator'], bar('')),
      visit(['translator'], bar('flex-wrap: wrap; row-gap: 8px;')),
    ]);
    assert.deepEqual(stiff.rules('translator'), ['covered-control'], stiff.summary);
    const { title, facts } = stiff.finding('translator', 'covered-control');
    assert.equal(title, 'They could not press "Opening hours", because it is outside of the screen.');
    assert.deepEqual(facts, []);
    assert.deepEqual(soft.rules('translator'), [], soft.summary);
    assert.equal(soft.page.normal.tried.length, 1, soft.summary);
  });

  it('finds frozen text, a broken date, a mismatch and a label without room', async () => {
    const result = await visit(['translator'], shop(false));
    assert.deepEqual(
      result.rules('translator').sort(),
      ['broken-value', 'cut-off-label', 'frozen-text', 'wrong-clock'],
      result.summary,
    );
    assert.equal(result.of('translator').verdict, 'turned-away');

    const frozen = result.finding('translator', 'frozen-text');
    assert.equal(frozen.severity, 'blocker');
    assert.equal(frozen.title, 'They pressed "Add a brass bell" and the page kept showing the old text.');
    assert.equal(frozen.normally, '"1 bell in your basket" appears.');
    assert.deepEqual(
      frozen.targets.map((target) => target.selector),
      ['#add'],
    );

    const broken = result.finding('translator', 'broken-value');
    assert.equal(broken.severity, 'friction');
    assert.equal(broken.title, 'The page shows them "It left the shed on Invalid Date".');
    assert.equal(broken.facts[0]?.value, 'It left the shed on Fri Dec 18 2026.');

    const clock = result.finding('translator', 'wrong-clock');
    assert.equal(clock.severity, 'note');
    assert.match(clock.facts[0]?.value ?? '', /^Hydration failed/);

    const label = result.finding('translator', 'cut-off-label');
    assert.equal(label.severity, 'note');
    assert.match(label.title, /^"Delivery times" is cut off/);
    assert.equal(label.targets.length, 1);
  });

  it('has nothing to say about the same shop once the four places are repaired', async () => {
    const result = await visit(['translator'], shop(true));
    assert.deepEqual(
      result.page.normal.tried.map((target) => target.name),
      ['Add a brass bell'],
    );
    assert.deepEqual(result.rules('translator'), [], result.summary);
    assert.equal(result.of('translator').verdict, 'got-in');
  });

  it('does not find the new number inside of an old one', async () => {
    const result = await visit(['translator'], {
      '/': page(`<main><h1>Bells of 2021 and 2022</h1>
<p>We count every bell that leaves the shed, with chalk on the door, and we have not lost one since then.</p>
<p id="count">1</p> <button type="button" id="add">Count one more</button></main>
<script>
  // The number has the element for itself, but the code holds on to the text inside.
  const known = document.getElementById('count').firstChild;
  document.getElementById('add').onclick = () => { known.nodeValue = String(Number(known.nodeValue) + 1); };
</script>`),
    });
    assert.deepEqual(result.rules('translator'), ['frozen-text'], result.summary);
    assert.deepEqual(
      result.finding('translator', 'frozen-text').facts.map(({ label, value }) => `${label}: ${value}`),
      ['You see: 2', 'They still see: 1'],
    );
  });

  it('does not miss English text on a page that speaks their language', async () => {
    const result = await visit(['translator'], { '/': inTheirLanguage });
    assert.deepEqual(result.rules('translator'), [], result.summary);
  });

  it('sees one part of the page crash, and knows which button did it', async () => {
    const result = await visit(['translator'], hotel({ boundary: 'throw error;', script: ANSWER }));
    assert.deepEqual(result.rules('translator'), ['translation-crash'], result.summary);
    const crash = result.finding('translator', 'translation-crash');
    assert.equal(crash.severity, 'friction');
    assert.equal(crash.title, 'They pressed "Is the room free?" and a part of the page crashed.');
    assert.deepEqual(
      crash.targets.map((target) => target.selector),
      ['#ask'],
    );
    assert.equal(crash.facts[0]?.label, 'Error');
    assert.equal(crash.example?.lang, 'jsx');
    assert.match(crash.facts[0]?.value ?? '', LOST);
    assert.equal(result.of('translator').verdict, 'struggled');
  });

  it('sees it as well when the error boundary only writes to the console, like React does', async () => {
    const result = await visit(['translator'], hotel({ boundary: 'console.error(error);', script: ANSWER }));
    assert.deepEqual(result.rules('translator'), ['translation-crash'], result.summary);
    const crash = result.finding('translator', 'translation-crash');
    assert.equal(crash.severity, 'friction');
    assert.equal(crash.targets[0]?.selector, '#ask');
    assert.match(crash.facts[0]?.value ?? '', LOST);
  });

  it('sees a part crash that nobody touched', async () => {
    const result = await visit(
      ['translator'],
      hotel({
        quiet: true,
        boundary: 'clearInterval(ticker); throw error;',
        script: `let knots = 10;
  const ticker = setInterval(() => guarded('weather', () => change('wind', wind, 'Wind of ' + ++knots + ' knots. ')), 450);`,
      }),
    );
    assert.deepEqual(result.rules('translator'), ['translation-crash'], result.summary);
    const crash = result.finding('translator', 'translation-crash');
    assert.equal(crash.severity, 'friction');
    assert.equal(crash.title, 'A part of the page crashed after the translation.');
    assert.equal(crash.targets.length, 0);
    assert.match(crash.facts[0]?.value ?? '', LOST);
  });

  it('does not blame a button that works for a crash that happens on its own', async () => {
    const result = await visit(
      ['translator'],
      hotel({
        // The button is fine. The wind crashes many times a second, so also while the button is pressed.
        script: `ask.onclick = () => { ask.after(Object.assign(document.createElement('p'), { textContent: 'The room is yours tonight.' })); ask.onclick = null; };
  let knots = 10;
  setInterval(() => change('wind', wind, 'Wind of ' + ++knots + ' knots. '), 120);`,
      }),
    );
    assert.deepEqual(result.rules('translator'), ['translation-crash'], result.summary);
    const crash = result.finding('translator', 'translation-crash');
    assert.equal(crash.title, 'A part of the page crashed after the translation.');
    assert.equal(crash.targets.length, 0);
  });

  it('says nothing about an error that everybody gets', async () => {
    const result = await visit(
      ['translator'],
      hotel({
        script: `ask.onclick = () => {
    ask.after(Object.assign(document.createElement('p'), { textContent: 'The room is yours tonight.' }));
    // Old code that nobody has cleaned up. It fails for every visitor, and nobody misses anything.
    document.getElementById('state').removeChild(ask);
  };`,
      }),
    );
    assert.deepEqual(
      result.page.normal.tried.map((target) => target.name),
      ['Is the room free?'],
    );
    assert.deepEqual(result.rules('translator'), [], result.summary);
  });

  it('has nothing to say once every text has an element of its own', async () => {
    const result = await visit(
      ['translator'],
      hotel({
        repaired: true,
        boundary: 'throw error;',
        script: `${ANSWER}
  let knots = 10;
  setInterval(() => guarded('weather', () => change('wind', wind, 'Wind of ' + ++knots + ' knots. ')), 450);`,
      }),
    );
    assert.deepEqual(
      result.page.normal.tried.map((target) => target.name),
      ['Is the room free?'],
    );
    assert.deepEqual(result.rules('translator'), [], result.summary);
    assert.equal(result.of('translator').verdict, 'got-in');
  });
});
