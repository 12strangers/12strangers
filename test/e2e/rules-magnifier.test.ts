/** The Magnifier zooms in to 400%, which leaves 320 by 256 pixels of the page. */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { page, visit } from '../helpers/site.ts';

const TEXT = `<p>The lake has three islands and one of them is ours. We rent it out by the night, with a boat, a stove and a box of matches.</p>
<p>There is no light except the one you bring. On clear nights that is one light too many.</p>
<p>Fish are welcome to stay in the lake. If you catch one anyway, the stove knows what to do.</p>`;

const ARABIC = `<h1>جزيرة للإيجار</h1>
<p>في البحيرة ثلاث جزر، وإحداها لنا. نؤجرها لليلة واحدة مع قارب وموقد وعلبة كبريت.</p>
<p>لا يوجد ضوء غير الذي تحضره معك. وفي الليالي الصافية يكون ذلك الضوء زائدا عن الحاجة.</p>`;

const BANNER = `<div class="cookie-banner" style="position: fixed; inset: auto 0 0; min-height: 150px; background: #fff; border-top: 1px solid">
<p>We use cookies to see who reads about islands.</p><button type="button">Accept all</button> <button type="button">Reject all</button></div>`;

/** A page whose question about cookies comes after a while, and goes away with the answer. */
const lateBanner = (delay: number, style: string): string =>
  page(`<h1>An island for one night</h1>${TEXT}${TEXT}${TEXT}
<script>
  setTimeout(() => {
    const banner = Object.assign(document.createElement('div'), { className: 'cookie-banner' });
    banner.style = 'position: fixed; background: #fff; border: 1px solid; ${style}';
    banner.innerHTML = '<p>We use cookies to see who reads about islands.</p><div><button type="button">Accept all</button> <button type="button">Reject all</button></div>';
    for (const button of banner.querySelectorAll('button')) button.onclick = () => banner.remove();
    document.body.append(banner);
  }, ${delay});
</script>`);

describe('The Magnifier', { concurrency: 4 }, () => {
  it('scrolls sideways, reads through a gap and may not zoom', async () => {
    const result = await visit(['magnifier'], {
      '/': page(
        `<header class="bar"><a href="/">Island</a> <a href="/boat">The boat</a> <a href="/stove">The stove</a> <a href="/price">Prices</a> <a href="/way">Directions</a> <a href="/ask">Questions</a></header>
<main><h1>An island for one night</h1>${TEXT}<div class="offer"><h2>From Monday to Thursday</h2><p>Ninety euros for the whole island, and the matches are on us.</p></div>${TEXT}${TEXT}</main>
<footer class="bar">Call us until six in the evening. After that we are on the lake and cannot hear you.</footer>`,
        {
          viewport: 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no',
          head: `<style>
  .offer { width: 860px; background: #eef }
  .bar { position: sticky; top: 0; background: #fff; padding: 20px }
  footer.bar { position: fixed; top: auto; bottom: 0; left: 0; right: 0 }
</style>`,
        },
      ),
    });
    assert.deepEqual(
      result.rules('magnifier').sort(),
      ['crowded-screen', 'sideways-scroll', 'zoom-locked'],
      result.summary,
    );
    const wide = result.finding('magnifier', 'sideways-scroll');
    assert.equal(wide.severity, 'friction');
    assert.match(
      wide.title,
      /^They had to scroll 5\d\d pixels sideways to read, on a screen that is 320 pixels wide\.$/,
    );
    assert.equal(wide.facts[0]?.value, '860px: <div class="offer">');
    assert.equal(wide.targets.length, 1);

    const crowd = result.finding('magnifier', 'crowded-screen');
    assert.equal(crowd.severity, 'friction');
    assert.match(crowd.title, /^Bars that never scroll away cover [5-8]\d% of their screen\.$/);
    assert.equal(crowd.facts.length, 2);

    assert.equal(result.finding('magnifier', 'zoom-locked').severity, 'friction');
  });

  it('loses the end of a line, in both directions of reading', async () => {
    const [clipped, arabic] = await Promise.all([
      visit(['magnifier'], {
        // Nothing can scroll sideways here, so the rest of the line is simply gone.
        '/': page(`<h1>An island for one night</h1><div class="row">${TEXT}</div>`, {
          head: '<style>body { overflow-x: hidden } .row { width: 700px }</style>',
        }),
      }),
      visit(['magnifier'], {
        '/': page(`${ARABIC}<div class="offer"><p>تسعون يورو للجزيرة كلها، من الاثنين إلى الخميس.</p></div>`, {
          lang: 'ar',
          html: 'dir="rtl"',
          head: '<style>.offer { width: 860px; background: #eef }</style>',
        }),
      }),
    ]);
    assert.deepEqual(clipped.rules('magnifier'), ['sideways-scroll'], clipped.summary);
    assert.equal(
      clipped.finding('magnifier', 'sideways-scroll').title,
      'Text runs off the right edge, and the page does not let them scroll there.',
    );
    assert.deepEqual(arabic.rules('magnifier'), ['sideways-scroll'], arabic.summary);
    const wide = arabic.finding('magnifier', 'sideways-scroll');
    assert.equal(wide.severity, 'friction');
    assert.equal(wide.facts[0]?.value, '860px: <div class="offer">');
  });

  it('has no trouble with things that are wide on purpose', async () => {
    const result = await visit(['magnifier'], {
      '/': page(
        `<header class="bar"><a href="/">Island</a> <button type="button" aria-expanded="false" aria-controls="menu">Menu</button></header>
<nav class="drawer" id="menu" aria-label="Menu"><a href="/boat">The boat</a> <a href="/stove">The stove</a></nav>
<div class="blob"></div>
<main><h1>An island for one night</h1>${TEXT}
<div class="scroller"><table><caption>Prices in euros</caption><tr>${['Day', 'Island', 'Boat', 'Stove', 'Matches', 'Silence'].map((name) => `<th>${name}</th>`).join('')}</tr>
<tr><td>Monday to Thursday</td><td>ninety</td><td>included</td><td>included</td><td>included</td><td>priceless</td></tr></table></div>
<div class="slides">${['The pier', 'The hut', 'The view'].map((name) => `<figure><h3>${name}</h3><p>A place to sit for a while.</p></figure>`).join('')}</div>
<pre><code>const nights = await island.free({ from: 'Monday', to: 'Thursday', guests: 2, light: 'none' });</code></pre>
${['A', 'B', 'C'].map((part) => `<section class="stack"><h2>Part ${part}</h2><p>Each part slides over the one before.</p></section>`).join('')}</main>`,
        {
          head: `<style>
  body { margin: 0; overflow-x: hidden }
  .bar { position: sticky; top: 0; z-index: 2; background: #fff; padding: 8px }
  .drawer { position: fixed; inset: 0 0 0 auto; width: 280px; background: #fff; transform: translateX(100%); visibility: hidden }
  .blob { position: absolute; top: 40px; left: 60%; width: 600px; height: 200px; border-radius: 50%; background: #def; z-index: -1 }
  .scroller, pre { overflow-x: auto } .scroller table { min-width: 700px }
  .slides { display: flex; overflow-x: auto } .slides figure { flex: 0 0 85%; margin: 0 }
  .stack { position: sticky; top: 0; height: 100vh; background: #fff }
</style>`,
        },
      ),
    });
    assert.deepEqual(result.rules('magnifier'), [], result.summary);
    assert.equal(result.of('magnifier').verdict, 'got-in');
  });

  it('knows what fills the screen for a reason', async () => {
    const [app, asked] = await Promise.all([
      // An app made of fixed parts is the page. It is not in the way of the page.
      visit(['magnifier'], {
        '/': page(
          `<nav style="position: fixed; inset: 0 auto 0 0; width: 80px; overflow: auto; background: #eee"><a href="/a">Today</a> <a href="/b">Later</a></nav>
<main style="position: fixed; inset: 0 0 0 80px; overflow: auto"><h1>Bookings</h1>${TEXT}</main>`,
        ),
      }),
      // Whoever leaves the banner open on purpose knows that it covers something.
      visit(['magnifier'], { '/': page(`<h1>An island</h1>${TEXT}${TEXT}${TEXT}${BANNER}`) }, { consent: 'ignore' }),
    ]);
    assert.deepEqual(app.rules('magnifier'), [], app.summary);
    assert.deepEqual(asked.rules('magnifier'), [], asked.summary);
  });

  it('minds a dialog only when its buttons are out of reach', async () => {
    const welcome = (style: string): string =>
      page(`<h1>An island</h1>${TEXT}${TEXT}${TEXT}
<div role="dialog" aria-modal="true" aria-label="Welcome" style="position: fixed; inset: 0; background: #fff; ${style}">
<h2>Welcome to the island</h2><button type="button">Look around</button>
<p style="margin: 200px 0">Boats leave when the lamp is lit.</p><button type="button">Tell me more</button></div>`);
    const [scrolls, stuck] = await Promise.all(
      ['overflow: auto', 'overflow: clip'].map((style) => visit(['magnifier'], { '/': welcome(style) })),
    );
    assert.deepEqual(scrolls?.rules('magnifier'), [], scrolls?.summary);
    assert.deepEqual(stuck?.rules('magnifier'), ['crowded-screen'], stuck?.summary);
  });

  it('answers a cookie banner that comes late, before it complains about the space', async () => {
    // Consent tools need a moment to load, and some come after the first look at the page.
    const results = await Promise.all(
      [1500, 1800, 2100].map((delay) =>
        visit(['magnifier'], { '/': lateBanner(delay, 'inset: auto 0 0; min-height: 180px') }),
      ),
    );
    for (const result of results) assert.deepEqual(result.rules('magnifier'), [], result.summary);
  });

  it('is stuck behind a cookie banner whose buttons are out of reach', async () => {
    // On a large window everybody can answer it. At 400% the buttons are below the edge, and nothing scrolls.
    const result = await visit(['magnifier'], {
      '/': lateBanner(
        0,
        'inset: 0 0 auto; height: 620px; display: flex; flex-direction: column; justify-content: space-between',
      ),
    });
    assert.deepEqual(result.rules('magnifier'), ['crowded-screen'], result.summary);
    const crowd = result.finding('magnifier', 'crowded-screen');
    assert.equal(crowd.severity, 'blocker');
    assert.match(crowd.facts[0]?.value ?? '', /cookie/i);
  });
});
