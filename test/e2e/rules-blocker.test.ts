/** The Blocker never lets ads and trackers through. The common rules have more pages for this visitor. */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fakeInternet, page, type Route, visit } from '../helpers/site.ts';

const internet = () =>
  fakeInternet({
    'www.googletagmanager.com': 'window.dataLayer?.hide?.end?.();',
    'www.google-analytics.com': 'window.ga = () => {};',
    'pagead2.googlesyndication.com': 'window.adsbygoogle = { loaded: true };',
  });

/** Google's snippet against flicker hides the page until the experiments are there, or until time is up. */
const antiFlicker = (patience: number): string => `<style>.async-hide { opacity: 0 !important }</style>
<script>
  (function (a, s, y, n, c, h, i) {
    s.className += ' ' + y;
    h.start = 1 * new Date();
    h.end = i = function () { s.className = s.className.replace(RegExp(' ?' + y), ''); };
    (a[n] = a[n] || []).hide = h;
    setTimeout(function () { i(); h.end = null; }, c);
    h.timeout = c;
  })(window, document.documentElement, 'async-hide', 'dataLayer', ${patience}, { 'GTM-1234': true });
</script>
<script async src="https://www.googletagmanager.com/gtm.js?id=GTM-1234"></script>`;

/** Used bikes. The older version gave its cards a class name that every ad blocker removes. */
const market = (repaired: boolean): Record<string, Route> => ({
  '/': page(
    `<main><h1>Used bikes</h1>
<p>Everything here has been ridden, repaired and ridden again. Prices are written on the saddle.</p>
<article class="${repaired ? 'bike' : 'ad-card'}"><h2>City bike, hardly used</h2><p>Bought last spring and ridden twice. The owner has moved to a hill and does not want to talk about it.</p></article>
<article class="${repaired ? 'bike' : 'ad-card'}"><h2>Cargo bike with a box</h2><p>Carried two children and one dog, sometimes at the same time. The brakes are new.</p></article>
<aside class="ad-slot"><p>Advertisement</p><ins class="adsbygoogle" data-ad-client="ca-pub-1" style="display: block; height: 90px"></ins></aside>
<button type="button" id="hours" aria-expanded="false">Show opening hours</button><p id="times" hidden>Tuesday to Saturday, nine to five.</p></main>
<script>
  window.ga?.('send', 'pageview');
  document.getElementById('hours').onclick = (event) => {
    try { gtag('event', 'hours'); } catch {}
    const times = document.getElementById('times');
    times.hidden = !times.hidden;
    event.currentTarget.setAttribute('aria-expanded', String(!times.hidden));
  };
</script>`,
    {
      head: `${antiFlicker(repaired ? 300 : 4000)}
<script async src="https://www.google-analytics.com/analytics.js"></script>
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"></script>`,
    },
  ),
});

const STORY = `<h1>The last lamplighter</h1>
<p>Every evening at dusk, Emil walks the harbor with a ladder. There are nineteen lamps, and he knows which of them sulk.</p>
<h2>A job without a successor</h2><p>The town has asked around for two years. Everybody likes the idea, and nobody likes the ladder.</p>
<p>He says that the lamps will tell us when it is time.</p>`;

/** About as many words as the story, so the page looks just as full as before. */
const WALL = `<h1>We see that you use an ad blocker</h1>
<p>Our stories are free because of the advertising around them. Without it we could not pay the people who write them for you.</p>
<h2>How to go on</h2><p>Please allow advertising on this page in the settings of your browser, and then load the page again.</p>
<p>Thank you very much for your understanding and your support.</p>`;

/** A paper that notices when its advertising script did not arrive. */
const paper = (notice: string): Record<string, Route> => ({
  '/': page(`<main id="story">${STORY}</main>
<template id="notice">${WALL}</template>
<script>
  const story = document.getElementById('story');
  const notice = () => document.getElementById('notice').content.cloneNode(true);
</script>
<script src="https://securepubads.g.doubleclick.net/tag/js/gpt.js" onerror="${notice}"></script>`),
});

const advertising = () => fakeInternet({ 'securepubads.g.doubleclick.net': 'window.googletag = { cmd: [] };' });

/** A bike whose price only shows after a pixel has been told about it. */
const bargain = (onPress: string): Record<string, Route> => ({
  '/': page(`<main><h1>Used bikes</h1>
<p>Everything here has been ridden, repaired and ridden again. We round every price down to the next ten.</p>
<h2>City bike</h2><p>Bought last spring and ridden twice. The owner has moved to a hill and does not want to talk about it.</p>
<button type="button" id="price">Show the price</button><p id="answer"></p></main>
<script src="https://connect.facebook.net/en_US/fbevents.js"></script>
<script>
  document.getElementById('price').onclick = () => {
    const answer = document.getElementById('answer');
    const track = () => fbq('track', 'ViewContent');
    const tell = () => { answer.textContent = 'It costs ninety euros, with a basket.'; };
    ${onPress}
  };
</script>`),
});

/** The page catches the mistake and says sorry. */
const sorry = (afterwards = ''): string => `try { track(); tell(); } catch (error) {
      answer.textContent = 'Something went wrong. Please try again later.';
      ${afterwards}
    }`;

/** The analytics hear from this page many times a second, also while somebody presses the button. */
const heartbeat: Record<string, Route> = {
  '/': page(
    `<main><h1>Used bikes</h1><p>Everything here has been ridden, repaired and ridden again. We round every price down to the next ten.</p>
<button type="button" id="hours">Show opening hours</button><p id="times"></p></main>
<script>
  document.getElementById('hours').onclick = () => {
    document.getElementById('times').textContent = 'Tuesday to Saturday, nine to five.';
  };
  addEventListener('load', () => setInterval(() => ga('send', 'event', 'still here'), 120));
</script>`,
    { head: '<script async src="https://www.google-analytics.com/analytics.js"></script>' },
  ),
};

const pixel = () => fakeInternet({ 'connect.facebook.net': 'window.fbq = () => {};' });

describe('The Blocker', { concurrency: 4 }, () => {
  it('waits for a blocked experiment and never sees the cards that look like ads', async () => {
    const result = await visit(['blocker'], market(false), { fakeInternet: internet() });
    assert.deepEqual(result.rules('blocker').sort(), ['held-back-page', 'missing-content'], result.summary);

    const held = result.finding('blocker', 'held-back-page');
    assert.equal(held.severity, 'friction');
    const seconds = Number(/for ([\d.]+) seconds/.exec(held.title)?.[1]);
    assert.ok(seconds >= 4 && seconds < 8, held.title);

    const missing = result.finding('blocker', 'missing-content');
    assert.match(missing.title, /"(City bike, hardly used|Cargo bike with a box)"/);
    assert.ok(!missing.facts.some((fact) => fact.value.includes('Advertisement')));
  });

  it('misses neither the ads nor the analytics when the page can do without them', async () => {
    const result = await visit(['blocker'], market(true), { fakeInternet: internet() });
    assert.deepEqual(
      result.page.normal.tried.map((target) => target.name),
      ['Show opening hours'],
    );
    assert.deepEqual(result.rules('blocker'), [], result.summary);
    assert.equal(result.of('blocker').verdict, 'got-in');
  });

  it('finds a wall in the place of the story, although the page is as full as before', async () => {
    const result = await visit(['blocker'], paper('story.replaceChildren(notice())'), { fakeInternet: advertising() });
    assert.deepEqual(result.rules('blocker'), ['missing-content'], result.summary);
    const finding = result.finding('blocker', 'missing-content');
    assert.equal(finding.severity, 'blocker');
    assert.match(finding.title, /^\d+% of the text never showed up for them, including "A job without a successor"\.$/);
    assert.equal(result.of('blocker').verdict, 'turned-away');
  });

  it('accepts a friendly request that leaves the story alone', async () => {
    const result = await visit(['blocker'], paper('story.after(notice())'), { fakeInternet: advertising() });
    assert.deepEqual(result.rules('blocker'), [], result.summary);
    assert.equal(result.of('blocker').verdict, 'got-in');
  });

  it('hears about a script that fails when they press something', async () => {
    const result = await visit(['blocker'], bargain('tell(); track();'), { fakeInternet: pixel() });
    assert.deepEqual(
      result.page.normal.tried.map((target) => target.name),
      ['Show the price'],
    );
    assert.deepEqual(result.rules('blocker'), ['page-error'], result.summary);
    const error = result.finding('blocker', 'page-error');
    assert.equal(error.severity, 'note');
    assert.equal(error.title, 'They pressed "Show the price" and a script failed.');
    assert.deepEqual(
      error.targets.map((target) => target.selector),
      ['#price'],
    );
    assert.match(error.facts[0]?.value ?? '', /fbq is not defined/);
  });

  it('does not blame a button for a script that fails on its own', async () => {
    const result = await visit(['blocker'], heartbeat, { fakeInternet: internet() });
    assert.deepEqual(
      result.page.normal.tried.map((target) => target.name),
      ['Show opening hours'],
    );
    assert.deepEqual(result.rules('blocker'), ['page-error'], result.summary);
    const error = result.finding('blocker', 'page-error');
    assert.equal(error.title, 'A script failed that works for a normal visitor.');
    assert.equal(error.targets.length, 0);
  });

  it('does not get in when a button answers with an error message instead of the price', async () => {
    const result = await visit(['blocker'], bargain(sorry()), { fakeInternet: pixel() });
    assert.deepEqual(result.rules('blocker'), ['error-message'], result.summary);
    assert.equal(result.of('blocker').verdict, 'struggled');
    const finding = result.finding('blocker', 'error-message');
    assert.equal(
      finding.title,
      'They pressed "Show the price" and got an error: "Something went wrong. Please try again later".',
    );
    assert.equal(finding.normally, '"It costs ninety euros, with a basket" appears.');
    assert.deepEqual(
      finding.targets.map((target) => target.selector),
      ['#price'],
    );
  });

  it('names the reason for an error message, once and not twice', async () => {
    const result = await visit(['blocker'], bargain(sorry('throw error;')), { fakeInternet: pixel() });
    assert.deepEqual(result.rules('blocker'), ['error-message'], result.summary);
    const [error] = result.finding('blocker', 'error-message').facts;
    assert.equal(error?.label, 'Error');
    assert.match(error?.value ?? '', /fbq is not defined/);
  });
});
