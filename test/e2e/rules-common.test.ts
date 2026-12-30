/**
 * The rules that every stranger shares.
 *
 * One page holds a different trap for each of five visitors, the way real sites
 * collect them over the years. Its twin has the same content, the same scripts
 * and the same look, with every trap repaired. Nobody may complain about that one.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fakeInternet, page, type Route, visit } from '../helpers/site.ts';

const internet = () =>
  fakeInternet({
    'connect.facebook.net': 'window.fbq = () => {};',
    'cdn.mxpnl.com': 'window.mixpanel = { init() {}, track() {} };',
    'ajax.googleapis.com':
      'window.$ = (at) => ({ append: (html) => document.querySelector(at).insertAdjacentHTML("beforeend", html) });',
  });

const REVIEWS = `<article><h3>Ready before lunch</h3><p>I left a wheel shaped like a crisp and got back something round.</p></article>
<article><h3>Honest about old bikes</h3><p>They told me my frame was not worth the money, and then found me another one for less.</p></article>
<article><h3>Good coffee as well</h3><p>The repair took an hour. I stayed for two.</p></article>`;

/** A bicycle workshop. With `repaired`, the five marked places are done properly. */
function workshop(repaired: boolean): Record<string, Route> {
  const pixel = repaired ? "window.fbq?.('track', 'ViewContent');" : "fbq('track', 'ViewContent');";
  return {
    '/': page(
      `<div class="splash" id="splash"></div>
<div id="root">
  <header><a href="/">Spoke</a> <nav><a href="/repairs">Repairs</a> <a href="/rentals">Rentals</a></nav></header>
  <main>
    <h1>Your bike, repaired while you work</h1>
    <p>Bring it before nine and pick it up after five. Most repairs take less than a day, and we call you before anything gets expensive.</p>
    <button type="button" id="hours" aria-expanded="false" aria-controls="times">Show opening hours</button>
    <div id="times" hidden>Tuesday to Saturday, from eight in the morning until six.</div>
    <h2>Free places</h2>
    <p id="places">${repaired ? '<span>Pick a day and we will look.</span>' : 'Pick a day and we will look.'}</p>
    <button type="button" id="saturday">Check Saturday</button>
    <section id="reviews"><h2>What people say</h2></section>
  </main>
  <footer><p>Spoke, 4 Harbor Street. The bell on the door is a real one.</p></footer>
</div>
<script>
  // The splash screen goes away when its animation ends. Without animations it never ends.
  document.getElementById('splash').addEventListener('animationend', (event) => event.target.remove());

  const hours = document.getElementById('hours');
  hours.onclick = () => {
    ${repaired ? '' : pixel}
    const times = document.getElementById('times');
    times.hidden = !times.hidden;
    hours.setAttribute('aria-expanded', String(!times.hidden));
    ${repaired ? pixel : ''}
  };

  // React keeps the text node of {places} and takes it out later. When the
  // browser has replaced it with a translation, that throws, and an error that
  // nobody catches removes the whole tree.
  const places = document.getElementById('places');
  const known = places.firstChild;
  document.getElementById('saturday').onclick = () => {
    try {
      if (known.parentNode !== places || places.firstChild === known) places.removeChild(known);
      places.append('Three places are free on Saturday morning.');
    } catch (error) {
      document.getElementById('root').replaceChildren();
      throw error;
    }
  };
</script>
<script>
  if (matchMedia('(prefers-color-scheme: dark)').matches)
    ${repaired ? "document.querySelector('.logo-dark')?.removeAttribute('hidden')" : "document.querySelector('.logo-dark').hidden = false"};
</script>
<script src="${repaired ? '/jquery.js' : 'https://ajax.googleapis.com/ajax/libs/jquery/3.7.1/jquery.min.js'}"></script>
<script>$('#reviews').append(${JSON.stringify(REVIEWS)});</script>`,
      {
        title: 'Spoke, bicycle repairs',
        head: `<script async src="https://connect.facebook.net/en_US/fbevents.js"></script>
<style>
  .splash { position: fixed; inset: 0; background: #fff; opacity: 0; animation: lift .5s ease-out; ${repaired ? 'pointer-events: none;' : ''} }
  @keyframes lift { from { opacity: 1; } to { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { *, ::before, ::after { animation: none !important; transition: none !important; } }
</style>`,
      },
    ),
    '/jquery.js':
      'window.$ = (at) => ({ append: (html) => document.querySelector(at).insertAdjacentHTML("beforeend", html) });',
  };
}

const APP = `<header><a href="/">Spoke</a></header><main><h1>Rent a bike by the hour</h1>
<p>Forty bikes stand ready at the harbor, from city bikes to one tandem that nobody has returned in a good mood yet.</p>
<h2>Prices</h2><p>Four euros for the first hour, two for every hour after that. Helmets and locks are included.</p>
<p>When you are done, leave the bike at the harbor or at the station. We will find it in the evening.</p></main>`;

/** An app that starts with a line about analytics. With `repaired`, the server sends the page and the line is guarded. */
const rental = (repaired: boolean): Record<string, Route> => ({
  '/': page(
    `<div id="root">${repaired ? APP : ''}</div>
<noscript>You need to enable JavaScript to run this app.</noscript>
<script src="https://cdn.mxpnl.com/libs/mixpanel-2-latest.min.js"></script>
<script src="/app.js"></script>`,
    { title: 'Spoke rentals' },
  ),
  '/app.js': `${repaired ? "window.mixpanel?.init('1234');" : "mixpanel.init('1234');"}
document.getElementById('root').innerHTML = ${JSON.stringify(APP)};`,
});

const FIVE = ['translator', 'blocker', 'firewalled', 'night-owl', 'calm-one'];

/**
 * Nine words and a button that changes its label after a press. When that fails, the framework takes the
 * whole page away. The repaired page has a second button, and nothing to read for a second after it.
 */
const honey = (repaired: boolean): Record<string, Route> => ({
  '/': page(
    `<main><h1>Honey</h1><p>Jars in your basket: <b id="jars">0</b></p>
<button type="button" id="add">${repaired ? '<span>Add a jar</span>' : 'Add a jar'}</button>${repaired ? ' <button type="button" id="who">Who made it?</button>' : ''}</main>
<script>
  const add = document.getElementById('add');
  let label = add.firstChild;
  let jars = 0;
  add.onclick = () => {
    try {
      ${repaired ? 'window.fbq?.' : 'fbq'}('track', 'AddToCart');
      const next = ${repaired ? "Object.assign(document.createElement('span'), { textContent: 'Add another jar' })" : "document.createTextNode('Add another jar')"};
      add.removeChild(label);
      add.append(next);
      label = next;
      document.getElementById('jars').textContent = ++jars;
    } catch (error) {
      document.body.replaceChildren();
      throw error;
    }
  };
  // Nothing is wrong with a page that is empty while the next part is on its way.
  document.getElementById('who')?.addEventListener('click', async () => {
    document.querySelector('main').replaceChildren();
    const answer = await fetch('/bees');
    document.querySelector('main').innerHTML = await answer.text();
  });
</script>`,
    { head: '<script async src="https://connect.facebook.net/en_US/fbevents.js"></script>' },
  ),
  '/bees': { body: '<h1>The bees</h1><p>About forty thousand of them, behind the church.</p>', delayMs: 1000 },
});

/** Guests wrote twelve letters. All of them together are many times as long as the page. */
const letters = (repaired: boolean): Record<string, Route> => ({
  '/': page(
    `<main><h1>A guest book by the lake</h1>
<p>People leave more here than they take with them. We keep every letter in a tin box under the stairs.</p>
<button type="button" id="all">Show all letters</button> <button type="button" id="newest">Only the newest letter</button>
<ol id="letters"></ol>
<button type="button" id="sunday">Ask about Sunday</button><p id="answer"></p></main>
<script>
  const letters = Array.from({ length: 12 }, (_, i) => 'Letter ' + (i + 1) + '. We came for one night and stayed for three, because the boat was slow, the soup was warm and nobody asked us when we wanted to leave.');
  const show = (count) => {
    document.getElementById('letters').replaceChildren(...letters.slice(0, count).map((text) => Object.assign(document.createElement('li'), { textContent: text })));
  };
  document.getElementById('all').onclick = () => show(12);
  document.getElementById('newest').onclick = () => show(1);
  document.getElementById('sunday').onclick = () => {
    ${repaired ? 'window.fbq?.' : 'fbq'}('track', 'Contact');
    document.getElementById('answer').textContent = 'On Sunday we sleep until the ducks complain.';
  };
  show(1);
</script>`,
    { head: '<script async src="https://connect.facebook.net/en_US/fbevents.js"></script>' },
  ),
});

describe('common rules', { concurrency: 4 }, () => {
  it('blames each trap on the visitor who falls into it', async () => {
    const result = await visit(FIVE, workshop(false), { fakeInternet: internet() });

    assert.deepEqual(result.rules('translator'), ['translation-crash'], result.summary);
    const blank = result.finding('translator', 'translation-crash');
    assert.equal(blank.severity, 'blocker');
    assert.equal(result.of('translator').verdict, 'turned-away');
    assert.equal(blank.title, 'They pressed "Check Saturday" and the whole page went blank.');
    assert.equal(blank.targets[0]?.selector, '#saturday');
    assert.match(blank.normally ?? '', /Three places are free on Saturday morning/);

    assert.deepEqual(result.rules('blocker'), ['dead-control'], result.summary);
    const dead = result.finding('blocker', 'dead-control');
    assert.equal(dead.severity, 'friction');
    assert.equal(result.of('blocker').verdict, 'struggled');
    assert.equal(dead.title, 'They pressed "Show opening hours" and nothing happened.');
    assert.equal(dead.targets[0]?.selector, '#hours');
    assert.ok(
      dead.facts.some((fact) => fact.value.includes('fbq is not defined')),
      result.summary,
    );

    // Facebook is out of reach for this one as well, so the same button is dead.
    assert.deepEqual(result.rules('firewalled').sort(), ['dead-control', 'missing-content'], result.summary);
    const missing = result.finding('firewalled', 'missing-content');
    assert.equal(missing.severity, 'friction');
    assert.match(missing.title, /% of the text never showed up for them, including "(Ready|Honest|Good) /);
    assert.ok(
      missing.facts.some((fact) => fact.value.includes('$ is not defined')),
      result.summary,
    );

    assert.deepEqual(result.rules('calm-one'), ['covered-control'], result.summary);
    const covered = result.finding('calm-one', 'covered-control');
    assert.equal(covered.severity, 'friction');
    assert.match(covered.title, /"Show opening hours" and "Check Saturday", because something lies on top/);
    assert.match(covered.facts[0]?.value ?? '', /splash/);

    assert.deepEqual(result.rules('night-owl'), ['page-error'], result.summary);
    const error = result.finding('night-owl', 'page-error');
    assert.equal(error.severity, 'note');
    assert.equal(result.of('night-owl').verdict, 'got-in');
    assert.match(error.facts[0]?.value ?? '', /null/);
  });

  it('has nothing to say about the same page once the traps are gone', async () => {
    const result = await visit(FIVE, workshop(true), { fakeInternet: internet() });
    assert.deepEqual(
      result.page.normal.tried.map((target) => target.name),
      ['Show opening hours', 'Check Saturday'],
      result.summary,
    );
    for (const id of FIVE) assert.deepEqual(result.rules(id), [], result.summary);
  });

  it('notices when a page never gets as far as showing anything', async () => {
    const result = await visit(['blocker', 'assistant'], rental(false), { fakeInternet: internet() });

    assert.deepEqual(result.rules('blocker'), ['blank-page'], result.summary);
    const blank = result.finding('blocker', 'blank-page');
    assert.equal(blank.severity, 'blocker');
    assert.equal(blank.title, 'They opened the page and it was empty.');
    assert.ok(
      blank.facts.some((fact) => fact.value.includes('mixpanel is not defined')),
      result.summary,
    );

    assert.deepEqual(result.rules('assistant'), ['ai-sees-nothing'], result.summary);
    const nothing = result.finding('assistant', 'ai-sees-nothing');
    assert.equal(nothing.severity, 'blocker');
    assert.equal(result.of('assistant').verdict, 'turned-away');
  });

  it('is happy with the same app when the server sends the page', async () => {
    const result = await visit(['blocker', 'assistant'], rental(true), { fakeInternet: internet() });
    for (const id of ['blocker', 'assistant']) assert.deepEqual(result.rules(id), [], result.summary);
  });

  it('sees a page of nine words go blank after a press', async () => {
    const result = await visit(['blocker', 'translator'], honey(false), { fakeInternet: internet() });
    const [blank, crash] = [result.finding('blocker', 'blank-page'), result.finding('translator', 'translation-crash')];
    assert.deepEqual(result.rules('blocker'), ['blank-page'], result.summary);
    assert.deepEqual(result.rules('translator'), ['translation-crash'], result.summary);
    for (const finding of [blank, crash]) {
      assert.equal(finding.severity, 'blocker');
      assert.equal(finding.title, 'They pressed "Add a jar" and the whole page went blank.');
      assert.equal(finding.targets[0]?.selector, '#add');
    }
    assert.ok(blank.facts.some((fact) => fact.value.includes('fbq is not defined')));
    assert.ok(crash.facts.some((fact) => fact.value.includes('removeChild')));
  });

  it('waits for a small page that is empty for a moment', async () => {
    const result = await visit(['blocker', 'translator'], honey(true), { fakeInternet: internet() });
    assert.deepEqual(
      result.page.normal.tried.map((target) => target.name),
      ['Add a jar', 'Who made it?'],
      result.summary,
    );
    for (const id of ['blocker', 'translator']) assert.deepEqual(result.rules(id), [], result.summary);
  });

  it('goes on after a long list that opens and closes again', async () => {
    const [broken, repaired] = await Promise.all(
      [false, true].map((fine) => visit(['blocker'], letters(fine), { fakeInternet: internet() })),
    );
    assert.ok(broken && repaired);
    for (const { page: seen, summary } of [broken, repaired])
      assert.deepEqual(
        seen.normal.tried.map((target) => target.name),
        ['Show all letters', 'Only the newest letter', 'Ask about Sunday'],
        summary,
      );
    assert.deepEqual(broken.rules('blocker'), ['dead-control'], broken.summary);
    const dead = broken.finding('blocker', 'dead-control');
    assert.equal(dead.title, 'They pressed "Ask about Sunday" and nothing happened.');
    assert.deepEqual(
      dead.targets.map((target) => target.selector),
      ['#sunday'],
    );
    assert.deepEqual(repaired.rules('blocker'), [], repaired.summary);
  });
});
