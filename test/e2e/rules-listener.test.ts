/** The Listener has the page read aloud. What has no name in the code has no name at all. */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { page, type Route, visit } from '../helpers/site.ts';

const PICTURE =
  '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#9bc"/></svg>';
const MENU_ICON =
  '<svg width="24" height="24" viewBox="0 0 24 24"><path d="M3 6h18M3 12h18M3 18h18" stroke="#000"/></svg>';

const STORY = [
  'The pottery is in the old fire station. We kept the pole, and visitors under ten may use it when their parents look away.',
  'We throw, trim and glaze everything here. The kiln runs twice a week, on Tuesday and on Friday, and the whole street gets a little warmer.',
  'A mug takes three weeks from the first lump of clay to your kitchen. Most of that time it only has to dry, and it cannot be hurried.',
  'You can watch, ask questions and get dirty. On Saturday morning there is a wheel for guests, and the first bowl is always a surprise.',
  'Our clay comes from a pit forty kilometers from here. It is dark, stubborn and full of small stones, which is why no two plates look the same.',
  'If something breaks on its way to you, send us a photo of the pieces. We make a new one and keep the photo for the wall.',
];

/** A pottery. With `repaired`, everything that can be seen can be heard as well. */
const pottery = (repaired: boolean): Record<string, Route> => ({
  '/': page(
    `<header><button type="button" class="icon"${repaired ? ' aria-label="Open the menu"' : ''}>${MENU_ICON}</button>
<a href="/" class="logo">${repaired ? '<img src="/logo.svg" alt="Clay Street, home" width="90" height="30">' : 'Clay Street'}</a>
<a href="/basket"${repaired ? ' aria-label="Basket"' : ''}><i class="fa fa-basket"></i></a></header>
<main>${repaired ? '<h1>Pots with a past</h1>' : '<div class="title">Pots with a past</div>'}
${STORY.map((text) => `<p>${text}</p>`).join('\n')}
<img src="/a.svg" width="300" height="200" ${repaired ? 'alt="A blue mug with a thumbprint in the glaze"' : ''}>
<img src="/b.svg" width="300" height="200" alt="${repaired ? 'Photo 2 of 12: a row of bowls drying by the window' : 'IMG_2931.jpg'}">
<img src="/wave.svg" width="300" height="40" alt="">
<button type="button" id="add">Add the mug to your basket</button><p id="message"${repaired ? ' role="status"' : ''}></p>
<form><p>${repaired ? '<label for="mail">Email</label>' : '<span>Email</span>'} <input type="email" id="mail" name="mail"></p>
<p>${repaired ? '<label>What are you looking for? <input name="wish"></label>' : '<span>What are you looking for?</span> <input name="wish">'}</p>
<div style="position: absolute; left: -9999px" aria-hidden="true"><input name="website" tabindex="-1" autocomplete="off"></div>
<button>Write to us</button></form></main>
<script>
  document.getElementById('add').onclick = () => {
    const message = document.getElementById('message');
    message.textContent = 'One mug is waiting for you.';
    setTimeout(() => { message.textContent = ''; }, 2500);
  };
</script>`,
    {
      lang: repaired ? 'en' : '',
      head: `<style>.fa-basket::before { font-family: FontAwesome; content: "\\f291" } .title { font-size: 32px }</style>`,
    },
  ),
  '/logo.svg': PICTURE,
  '/a.svg': PICTURE,
  '/b.svg': PICTURE,
  '/wave.svg': PICTURE,
});

describe('The Listener', { concurrency: 4 }, () => {
  it('hears buttons without a name, file names and silence', async () => {
    const result = await visit(['listener'], pottery(false));
    assert.deepEqual(
      result.rules('listener').sort(),
      ['image-noise', 'no-headings', 'no-language', 'silent-update', 'unlabeled-field', 'unnamed-control'],
      result.summary,
    );
    assert.equal(result.of('listener').verdict, 'turned-away');

    // The menu, and the basket whose icon font has no letter that can be read aloud.
    const unnamed = result.finding('listener', 'unnamed-control');
    assert.equal(unnamed.severity, 'friction');
    assert.equal(unnamed.title, '2 controls have no name. They heard "button" each time.');
    assert.equal(unnamed.targets.length, 2);

    // Both fields, but not the trap for robots, which nobody hears.
    const fields = result.finding('listener', 'unlabeled-field');
    assert.equal(fields.severity, 'blocker');
    assert.equal(fields.title, '2 fields never say what belongs in them.');

    const pictures = result.finding('listener', 'image-noise');
    assert.equal(pictures.severity, 'friction');
    assert.equal(pictures.title, 'They heard "IMG_2931.jpg" instead of what the picture shows.');
    assert.equal(pictures.targets.length, 2);

    const silent = result.finding('listener', 'silent-update');
    assert.equal(silent.severity, 'note');
    assert.equal(silent.title, 'They pressed "Add the mug to your basket" and heard nothing.');
    assert.equal(silent.normally, 'You see "One mug is waiting for you".');

    assert.equal(result.finding('listener', 'no-language').severity, 'note');
    assert.equal(result.finding('listener', 'no-headings').severity, 'note');
  });

  it('hears a name for everything on the repaired page', async () => {
    const result = await visit(['listener'], pottery(true));
    assert.deepEqual(result.rules('listener'), [], result.summary);
    assert.equal(result.of('listener').verdict, 'got-in');
  });

  it('knows the many ways to give something a name', async () => {
    const result = await visit(['listener'], {
      '/': page(
        `<h1>Clay by the kilo</h1><p>Ten kilos fit in a bicycle basket. We know, because we have tried twelve.</p>
<button type="button"><span class="for-readers">Share this page</span>${MENU_ICON}</button>
<button type="button"><svg width="24" height="24" role="img"><title>Search</title><path d="M3 6h18"/></svg></button>
<button type="button" title="Close">×</button>
<a href="/cart" aria-labelledby="cart"><svg width="24" height="24" aria-hidden="true"><path d="M3 6h18"/></svg></a><span id="cart" hidden>Your basket</span>
<input type="search" name="q" placeholder="Search the clay"> <input name="who" title="Your name">
<img src="/dots.svg" role="presentation" width="300" height="40">
<pre><code>clay --kilos 10</code></pre><button type="button" id="copy">Copy</button>
<script>
  document.getElementById('copy').onclick = (event) => {
    const button = event.currentTarget;
    button.textContent = 'Copied';
    setTimeout(() => { button.textContent = 'Copy'; }, 2000);
  };
</script>`,
        {
          head: '<style>.for-readers { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap }</style>',
        },
      ),
      '/dots.svg': PICTURE,
    });
    assert.deepEqual(result.rules('listener'), [], result.summary);
  });
});
