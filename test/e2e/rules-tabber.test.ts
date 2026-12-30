/** The Tabber has no mouse. Keys have to reach everything, and the page has to show where they are. */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { page, type Route, visit } from '../helpers/site.ts';

const TOGGLE = `const toggle = (button, part) => {
  part.hidden = !part.hidden;
  button.setAttribute('aria-expanded', String(!part.hidden));
};`;

/** Questions about bread. With `repaired`, they open with keys as well, and the focus has a ring. */
const questions = (repaired: boolean): Record<string, Route> => ({
  '/': page(
    `<nav><a href="/">Crumb</a> <a href="/bread">Bread</a> <a href="/shop">Shop</a> <a href="/visit">Visit us</a></nav>
<main><h1>Questions about bread</h1>
<p>We answer everything in writing, because both of us have our hands in dough until noon.</p>
${
  repaired
    ? '<h2><button type="button" class="question" aria-expanded="false">Can I freeze it?</button></h2>'
    : '<div class="question">Can I freeze it?</div>'
}
<p hidden>Yes. Slice it first, and it goes straight from the freezer into the toaster.</p>
<div role="button" tabindex="0" class="question" id="ship" aria-expanded="false">Do you ship abroad?</div>
<p hidden>Only to people who are very hungry and live close to the border.</p>
<button type="button" id="order" aria-expanded="false">When do I have to order?</button>
<p hidden>Before six in the evening. The dough needs the night.</p></main>
<script>
  ${TOGGLE}
  for (const question of document.querySelectorAll('.question, #order')) {
    const answer = (question.closest('h2') ?? question).nextElementSibling;
    question.addEventListener('click', () => toggle(question, answer));
  }
  ${repaired ? "document.getElementById('ship').addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.currentTarget.click(); } });" : ''}
</script>`,
    {
      head: `<style>
  .question { cursor: pointer; padding: 8px 0 }
  a, button, [tabindex] { outline: none }
  ${repaired ? ':focus-visible { outline: 3px solid #06c; outline-offset: 2px }' : ''}
</style>`,
    },
  ),
});

const EDITOR = (leaves: boolean): string => `<h1>Leave a note for the baker</h1>
<nav><a href="/">Crumb</a> <a href="/bread">Bread</a></nav>
<textarea aria-label="Your note" id="note" rows="5"></textarea>
<p>She reads them in the morning, before the first loaf is out.</p>
<button type="button">Pick a pen</button> <a href="/notes">Older notes</a> <a href="/rules">House rules</a>
<script>
  // Tab writes spaces, like in an editor for code.
  let leaving = false;
  document.getElementById('note').addEventListener('keydown', (event) => {
    if (event.key === 'Escape') leaving = ${leaves};
    if (event.key !== 'Tab' || leaving) return;
    event.preventDefault();
    event.target.setRangeText('  ', event.target.selectionStart, event.target.selectionEnd, 'end');
  });
</script>`;

const LINKS = ['Bread', 'Cakes', 'Coffee', 'Jobs', 'Contact'].map((name) => `<a href="/${name}">${name}</a>`).join(' ');

describe('The Tabber', { concurrency: 4 }, () => {
  it('skips a div, gets no answer to Enter and never sees the focus', async () => {
    const result = await visit(['tabber'], questions(false));
    assert.deepEqual(
      result.rules('tabber').sort(),
      ['click-only-control', 'invisible-focus', 'unreachable-control'],
      result.summary,
    );

    const skipped = result.finding('tabber', 'unreachable-control');
    // One of three. As soon as it is a pattern, it is a blocker.
    assert.equal(skipped.severity, 'friction');
    assert.equal(skipped.title, 'They could not reach "Can I freeze it?" with the keyboard.');
    assert.equal(skipped.targets.length, 1);

    const deaf = result.finding('tabber', 'click-only-control');
    assert.equal(deaf.severity, 'friction');
    assert.equal(deaf.title, 'They pressed Enter on "Do you ship abroad?" and nothing happened.');
    assert.equal(deaf.targets[0]?.selector, '#ship');

    const unseen = result.finding('tabber', 'invisible-focus');
    assert.equal(unseen.severity, 'friction');
    assert.equal(unseen.title, 'Nothing on the page showed them where they were.');
  });

  it('is content once the questions are buttons and the focus has a ring', async () => {
    const result = await visit(['tabber'], questions(true));
    assert.equal(result.page.normal.tried.length, 3, result.summary);
    assert.deepEqual(result.rules('tabber'), [], result.summary);
    assert.equal(result.of('tabber').verdict, 'got-in');
  });

  it('gets stuck in an editor that keeps the Tab key', async () => {
    const result = await visit(['tabber'], { '/': page(EDITOR(false)) });
    assert.deepEqual(result.rules('tabber'), ['keyboard-trap'], result.summary);
    const trap = result.finding('tabber', 'keyboard-trap');
    assert.equal(trap.severity, 'blocker');
    assert.match(trap.title, /^Focus got stuck at "Your note" after \d+ presses of Tab\.$/);
    assert.equal(trap.targets[0]?.selector, '#note');
    assert.equal(result.of('tabber').verdict, 'turned-away');
  });

  it('leaves the same editor with Escape', async () => {
    const result = await visit(['tabber'], { '/': page(EDITOR(true)) });
    assert.deepEqual(result.rules('tabber'), [], result.summary);
  });

  it('walks through a menu that is closed', async () => {
    const drawer = (closed: string): Record<string, Route> => ({
      '/': page(
        `<header><a href="/">Crumb</a></header><nav class="drawer">${LINKS}</nav>
<main><h1>Bread, mostly</h1><p>Two people, one oven, and a door that sticks when it rains.</p><a href="/order">Order for tomorrow</a></main>`,
        {
          head: `<style>.drawer { position: fixed; inset: 0 auto 0 0; width: 280px; background: #fff; transform: translateX(-100%); ${closed} }</style>`,
        },
      ),
    });
    const [open, hidden] = await Promise.all([
      visit(['tabber'], drawer('')),
      visit(['tabber'], drawer('visibility: hidden;')),
    ]);
    assert.deepEqual(open.rules('tabber'), ['focus-goes-missing'], open.summary);
    const lost = open.finding('tabber', 'focus-goes-missing');
    assert.equal(lost.severity, 'friction');
    assert.equal(lost.title, 'For 5 presses of Tab in a row, the focus was somewhere they could not see.');
    assert.deepEqual(
      lost.targets.map((target) => target.name),
      ['Bread', 'Cakes', 'Coffee', 'Jobs', 'Contact'],
    );
    assert.deepEqual(hidden.rules('tabber'), [], hidden.summary);
  });

  it('sees the focus through a layer that only catches clicks', async () => {
    const shop = (layer: string): Record<string, Route> => ({
      '/': page(
        `<main><h1>Bread, mostly</h1><p>Two people, one oven, and a door that sticks when it rains.</p>${LINKS}</main><div class="layer"></div>`,
        { head: `<style>.layer { position: fixed; inset: 0; ${layer} }</style>` },
      ),
    });
    const [clear, veil, curtain] = await Promise.all([
      visit(['tabber'], shop('')),
      visit(['tabber'], shop('background: rgb(0 0 0 / 0.3)')),
      visit(['tabber'], shop('background: rgb(0 0 0 / 0.9)')),
    ]);
    for (const { rules, summary } of [clear, veil]) assert.deepEqual(rules('tabber'), [], summary);
    assert.deepEqual(curtain.rules('tabber'), ['focus-goes-missing'], curtain.summary);
    assert.match(curtain.finding('tabber', 'focus-goes-missing').facts[0]?.value ?? '', /class="layer"/);
  });

  it('knows the usual widgets', async () => {
    const result = await visit(['tabber'], {
      '/': page(
        `<a class="skip" href="#main">Skip to content</a>
<nav><ul class="menu"><li><a href="/bread">Bread</a><ul><li><a href="/rye">Rye</a></li><li><a href="/wheat">Wheat</a></li><li><a href="/spelt">Spelt</a></li></ul></li><li><a href="/visit">Visit us</a></li></ul></nav>
<main id="main"><h1>Bake with us</h1>
<div role="toolbar" aria-label="Size"><button type="button" aria-pressed="true" tabindex="0">Small</button><button type="button" aria-pressed="false" tabindex="-1">Medium</button><button type="button" aria-pressed="false" tabindex="-1">Large</button></div>
<article class="card"><h2><a href="/course">A day with sourdough</a></h2><p>Bring an apron and a jar. You leave with a pet that needs flour twice a week.</p></article>
<form><label>Your name <input name="who"></label> <label>Day <input type="date" name="day"></label></form>
<audio controls src="/oven.wav"></audio></main>
<div role="dialog" aria-modal="true" aria-label="Closed on Monday" class="modal" id="modal"><p>We are closed on Monday. The oven needs a rest.</p><button type="button" id="close">Close</button> <button type="button" id="remind">Remind me</button></div>
<script>
  const sizes = [...document.querySelectorAll('[role="toolbar"] button')];
  sizes.forEach((size, i) => {
    size.onclick = () => sizes.forEach((other) => other.setAttribute('aria-pressed', String(other === size)));
    size.onkeydown = (event) => {
      const way = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!way) return;
      const next = sizes[(i + way + sizes.length) % sizes.length];
      sizes.forEach((other) => { other.tabIndex = other === next ? 0 : -1; });
      next.focus();
    };
  });
  // The dialog keeps the focus inside on purpose, and Escape closes it.
  const modal = document.getElementById('modal');
  const inside = [...modal.querySelectorAll('button')];
  document.getElementById('close').onclick = () => modal.remove();
  inside[0].focus();
  addEventListener('keydown', (event) => {
    if (!modal.isConnected) return;
    if (event.key === 'Escape') modal.remove();
    if (event.key !== 'Tab') return;
    event.preventDefault();
    inside[(inside.indexOf(document.activeElement) + 1) % inside.length].focus();
  });
</script>`,
        {
          head: `<style>
  .skip { position: absolute; top: 0; left: 0; padding: 12px; background: #fff; transform: translateY(-110%); transition: transform .2s }
  .skip:focus { transform: none }
  .menu, .menu ul { list-style: none; margin: 0; padding: 0 }
  .menu > li { position: relative; display: inline-block; padding: 10px }
  .menu ul { position: absolute; z-index: 1; background: #fff; border: 1px solid #ccc; padding: 10px; opacity: 0; visibility: hidden; transition: opacity .2s, visibility .2s }
  .menu li:hover > ul, .menu li:focus-within > ul { opacity: 1; visibility: visible }
  .card { position: relative; border: 1px solid #ccc; padding: 24px }
  .card a { outline: none }
  .card a::after { content: ''; position: absolute; inset: 0 }
  .card a:focus-visible::after { outline: 3px solid #06c }
  .modal { position: fixed; inset: 30%; background: #fff; border: 2px solid #333; padding: 20px }
  input:focus { outline: none }
</style>`,
        },
      ),
    });
    assert.deepEqual(result.rules('tabber'), [], result.summary);
    assert.equal(result.of('tabber').verdict, 'got-in');
  });
});
