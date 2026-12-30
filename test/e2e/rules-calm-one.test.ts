/** The Calm One has asked the computer for less motion. Things should stand still, and still be there. */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { page, type Route, visit } from '../helpers/site.ts';

const QUOTES = [
  [
    'Warm feet at last',
    'I ordered one pair to try them. My sister has them now, and I have ordered three more.',
    'Ada',
  ],
  ['The dog approves', 'He used to carry off every sock in the house. These he only carries to me.', 'Bruno'],
  ['Better than a letter', 'I send a pair to my father every winter. He answers with a photo of his feet.', 'Chioma'],
];

/** Socks. With `repaired`, less motion means less motion, and nothing goes missing. */
const socks = (repaired: boolean): Record<string, Route> => ({
  '/': page(
    `<h1>Socks from sheep we know</h1>
<div class="strip"><div class="belt">${['Wool from our own hills', 'Free darning for two years', 'Left and right are different'].map((text) => `<span>${text}</span>`).join('')}</div></div>
<p>Forty sheep live behind the house. In spring they get a haircut, and by autumn it has become about nine hundred pairs of socks.</p>
<section class="reveal"><h2>How we knit</h2><p>Two machines from 1962 do the straight parts. The heel is made by hand, because no machine has ever understood heels.</p></section>
${repaired ? '<button type="button" id="pause">Pause the animation</button>' : ''}
<script>
  // The section gets its class when people scroll to it. Its animation does the rest.
  new IntersectionObserver((entries, observer) => {
    for (const { isIntersecting, target } of entries)
      if (isIntersecting) {
        target.classList.add('seen');
        observer.unobserve(target);
      }
  }).observe(document.querySelector('.reveal'));
  const pause = document.getElementById('pause');
  // Where nothing moves, there is nothing to pause.
  if (pause) pause.hidden = matchMedia('(prefers-reduced-motion: reduce)').matches;
  pause?.addEventListener('click', () => {
    const belt = document.querySelector('.belt');
    const runs = belt.style.animationPlayState !== 'paused';
    belt.style.animationPlayState = runs ? 'paused' : 'running';
    pause.textContent = runs ? 'Play the animation' : 'Pause the animation';
  });
</script>`,
    {
      head: `<style>
  .strip { overflow: hidden } .belt { display: flex; gap: 40px; width: max-content; padding: 24px; animation: slide 12s linear infinite } .belt span { width: 420px }
  @keyframes slide { to { transform: translateX(-50%) } }
  .reveal { opacity: 0 } .reveal.seen { animation: rise .8s forwards }
  @keyframes rise { from { opacity: 0; transform: translateY(24px) } to { opacity: 1 } }
  @media (prefers-reduced-motion: reduce) { .reveal { animation: none !important; ${repaired ? 'opacity: 1' : ''} } ${repaired ? '.belt { animation: none }' : ''} }
</style>`,
    },
  ),
});

describe('The Calm One', { concurrency: 4 }, () => {
  it('misses what only an animation would show, and sees what never stops', async () => {
    const result = await visit(['calm-one'], socks(false));
    assert.deepEqual(result.rules('calm-one').sort(), ['hidden-without-motion', 'keeps-moving'], result.summary);

    const hidden = result.finding('calm-one', 'hidden-without-motion');
    assert.equal(hidden.severity, 'friction');
    assert.match(
      hidden.title,
      /^"How we knit" and .* never appeared, because the animation that reveals it was switched off\.$/,
    );
    assert.equal(hidden.facts[0]?.value, 'opacity: 0');
    assert.match(hidden.targets[0]?.html ?? '', /class="reveal seen"/);

    const moving = result.finding('calm-one', 'keeps-moving');
    assert.equal(moving.severity, 'friction');
    assert.match(moving.title, /although they asked for less motion\.$/);
    assert.match(moving.targets[0]?.html ?? '', /class="belt"/);
  });

  it('finds a calm page where nothing is missing', async () => {
    const result = await visit(['calm-one'], socks(true));
    assert.deepEqual(
      result.page.normal.tried.map((target) => target.name),
      ['Pause the animation'],
    );
    assert.deepEqual(result.rules('calm-one'), [], result.summary);
    assert.equal(result.of('calm-one').verdict, 'got-in');
  });

  it('accepts quotes that take turns, short effects and a small spinner', async () => {
    const result = await visit(['calm-one'], {
      '/': page(
        `<h1>What people say about our socks</h1>
<section class="quotes" aria-roledescription="carousel" aria-label="Letters">${QUOTES.map(
          ([title, text, name], i) =>
            `<figure class="quote${i === 0 ? ' on' : ''}"><h2>${title}</h2><blockquote>${text}</blockquote><figcaption>${name}</figcaption></figure>`,
        ).join('')}</section>
<section class="rise"><h2>Write to us</h2><p>We read every letter aloud in the stable. The sheep like the ones about snow.</p></section>
<p><span class="spinner" role="img" aria-label="The next parcel is on its way"></span> The next parcel leaves today.</p>
<p class="pulse">New colors in January</p>
<script>
  // The quotes change on their own, unless somebody has asked for less motion.
  const quotes = [...document.querySelectorAll('.quote')];
  let open = 0;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    setInterval(() => {
      quotes[open].classList.remove('on');
      open = (open + 1) % quotes.length;
      quotes[open].classList.add('on');
    }, 900);
</script>`,
        {
          head: `<style>
  .quotes { position: relative; height: 200px } .quote { position: absolute; inset: 0; margin: 0; opacity: 0; transition: opacity .3s } .quote.on { opacity: 1 }
  .rise { opacity: 0; animation: rise .8s .2s forwards } @keyframes rise { from { opacity: 0; transform: translateY(20px) } to { opacity: 1 } }
  .spinner { display: inline-block; width: 24px; height: 24px; border: 3px solid #ccc; border-top-color: #333; border-radius: 50%; animation: turn 1s linear infinite } @keyframes turn { to { transform: rotate(1turn) } }
  .pulse { animation: pulse 2s infinite } @keyframes pulse { 50% { opacity: .5 } }
  /* The usual reset: animations end at once, but they do end. */
  @media (prefers-reduced-motion: reduce) { .rise, .pulse { animation-duration: .01ms !important; animation-iteration-count: 1 !important } }
</style>`,
        },
      ),
    });
    assert.deepEqual(result.rules('calm-one'), [], result.summary);
  });
});
