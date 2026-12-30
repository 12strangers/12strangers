/** Pages that an outside review of the code came up with. Each of them was judged wrongly once. */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fakeInternet, page, visit } from '../helpers/site.ts';

const STORY = `<h1>Goats that mow your lawn</h1>
<p>Four goats arrive on Monday and leave when the grass is short. You feed them nothing, they say thank you in their own way.</p>
<p>They have eaten one hat so far. It was a nice hat, and we have paid for it.</p>`;

describe('A second look', { concurrency: 4 }, () => {
  it('The Decliner does not take "necessary and optional" for a no', async () => {
    const internet = fakeInternet({ 'static.hotjar.com': 'window.hj = () => {};' });
    const banner = `<div id="onetrust-banner-sdk" style="position: fixed; inset: auto 0 0; background: #fff">
<p>We use cookies.</p>
<button id="yes">Accept necessary and optional cookies</button> <button id="no">Reject all</button></div>
<script>
  const banner = document.getElementById('onetrust-banner-sdk');
  const track = () => document.head.append(Object.assign(document.createElement('script'), { src: 'https://static.hotjar.com/c/hotjar-1.js' }));
  document.getElementById('yes').onclick = () => { localStorage.answer = 'yes'; banner.remove(); track(); };
  document.getElementById('no').onclick = () => { localStorage.answer = 'no'; banner.remove(); };
  if (localStorage.answer) banner.remove();
  if (localStorage.answer === 'yes') track();
</script>`;
    const result = await visit(
      ['decliner'],
      { '/': page(`<main>${STORY}</main>${banner}`) },
      { fakeInternet: internet },
    );
    assert.deepEqual(result.rules('decliner'), [], result.summary);
  });

  it('The Decliner sees that most of the text is gone, also next to a word about cookies', async () => {
    const more = Array.from(
      { length: 7 },
      (_, i) => `<p>Goat number ${i + 1} likes thistles, old boots and the quiet hour before the rain begins.</p>`,
    ).join('');
    const banner = `<div id="onetrust-banner-sdk" style="position: fixed; inset: auto 0 0; background: #fff">
<p>We use cookies.</p><button id="yes">Accept all</button> <button id="no">Reject all</button></div>
<script>
  const banner = document.getElementById('onetrust-banner-sdk');
  document.getElementById('yes').onclick = () => { localStorage.answer = 'yes'; banner.remove(); };
  document.getElementById('no').onclick = () => { localStorage.answer = 'no'; banner.remove(); };
  if (localStorage.answer) banner.remove();
  if (localStorage.answer === 'no') document.getElementById('more').innerHTML = '<p>Cookie preferences saved.</p>';
</script>`;
    const result = await visit(['decliner'], {
      '/': page(`<main>${STORY}<div id="more"><h2>Meet the goats</h2>${more}</div></main>${banner}`),
    });
    assert.equal(result.finding('decliner', 'missing-content').severity, 'blocker');
  });

  it('The Real Name leaves the name of a project alone when the newsletter next to it asks for an address', async () => {
    const result = await visit(['real-name'], {
      '/': page(`<main><h1>Your workshop</h1>
<h2>Create a project</h2><label>Name <input pattern="[A-Za-z ]+"></label>
<h2>Newsletter</h2><label>Email <input type="email"></label></main>`),
    });
    assert.deepEqual(result.rules('real-name'), [], result.summary);
  });

  it('The Real Name still knows whose name it is in a form without a form element', async () => {
    const result = await visit(['real-name'], {
      '/': page(`<main><h1>Book a goat</h1><div><p><label>Name <input pattern="[A-Za-z ]+"></label></p>
<p><label>Email <input type="email"></label></p></div></main>`),
    });
    assert.deepEqual(result.rules('real-name'), ['name-refused'], result.summary);
  });

  it('The Real Name notices when a field swallows a whole name', async () => {
    const result = await visit(['real-name'], {
      '/': page(`<main><h1>Book a goat</h1><label>Last name
<input autocomplete="family-name" oninput="this.value = this.value.replace(/[^A-Za-z' -]/g, '')"></label></main>`),
    });
    const { facts, title } = result.finding('real-name', 'name-refused');
    assert.match(`${title} ${JSON.stringify(facts)}`, /李娜/, result.summary);
  });

  it('The Real Name notices when a field changes a name, and does not call that a closed door', async () => {
    const result = await visit(['real-name'], {
      '/': page(`<main><h1>Book a goat</h1><label>Last name
<input autocomplete="family-name" oninput="this.value = this.value.replace(/['’]/g, '')"></label></main>`),
    });
    const { severity, facts } = result.finding('real-name', 'name-refused');
    assert.equal(severity, 'friction', result.summary);
    assert.match(JSON.stringify(facts), /OBrien/);
  });

  it('The Real Name accepts another kind of apostrophe and capital letters', async () => {
    const result = await visit(['real-name'], {
      '/': page(`<main><h1>Book a goat</h1><label>Last name
<input autocomplete="family-name" oninput="this.value = this.value.replace(/’/g, String.fromCharCode(39)).toUpperCase()"></label></main>`),
    });
    assert.deepEqual(result.rules('real-name'), [], result.summary);
  });

  it('nobody is praised for a page that asked them for a login', async () => {
    let loads = 0;
    const result = await visit(['tabber'], {
      '/': () =>
        ++loads <= 2
          ? { body: page(`<main><h1>Your goats</h1><p>Berta and Hugo are fine and send their regards.</p></main>`) }
          : { status: 401, body: page('<main><h1>Your goats</h1><p>Please sign in to continue.</p></main>') },
    });
    assert.equal(result.of('tabber').verdict, 'unsure', result.summary);
    assert.match(result.of('tabber').headline, /asked this visit for a login/);
  });

  it('a button with a very long address is found again', async () => {
    const deep = Array.from({ length: 30 }, (_, i) => `<section-with-a-long-name-${i}><i></i>`).join('');
    const result = await visit(
      ['blocker'],
      {
        '/': page(`<main>${STORY}${deep}<button>Show the goats</button><p></p></main>
<script async src="https://www.googletagmanager.com/gtm.js?id=GTM-1234"></script>
<script>
  document.querySelector('button').onclick = () => {
    if (window.tagged) document.querySelector('button + p').textContent = 'Berta, Hugo and Wilma.';
  };
</script>`),
      },
      { fakeInternet: fakeInternet({ 'www.googletagmanager.com': 'window.tagged = true;' }) },
    );
    assert.deepEqual(result.rules('blocker'), ['dead-control'], result.summary);
  });

  it('The Old Phone does not call a photo with the text below it empty', async () => {
    const result = await visit(['old-phone'], {
      '/': page(`<div class="photo">Goats</div><main>${STORY}</main>`, {
        head: `<style>body { margin: 0; display: flex } .photo { width: 50%; height: 100vh; background: #9bc }
@media (max-width: 700px) { body { display: block } .photo { width: 100%; height: 110vh } }</style>`,
      }),
    });
    assert.ok(!result.rules('old-phone').includes('slow-to-show'), result.summary);
  });

  it('The Tabber believes its own feet', async () => {
    const result = await visit(['tabber'], {
      '/': page(
        `<main><h1>Pick a goat</h1>
<button tabindex="-1" id="a">Show Berta</button> <button tabindex="-1" id="b">Show Hugo</button>
<p id="said">Nobody yet.</p><a href="/all" id="c">All goats</a></main>
<script>
  const stops = ['a', 'b', 'c'].map((id) => document.getElementById(id));
  addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const next = stops[stops.indexOf(document.activeElement) + 1];
    if (!next) return;
    event.preventDefault();
    next.focus();
  });
  document.getElementById('a').onclick = () => { document.getElementById('said').textContent = 'Berta eats hats.'; };
  document.getElementById('b').onclick = () => { document.getElementById('said').textContent = 'Hugo sleeps all day.'; };
</script>`,
        { head: '<style>:focus { outline: 4px solid #a00 }</style>' },
      ),
      '/all': page(STORY),
    });
    assert.deepEqual(result.rules('tabber'), [], result.summary);
  });

  it('The Tabber only blames what failed both times', async () => {
    let loads = 0;
    const deaf = (): string => (loads === 3 ? 'ab' : loads === 4 ? 'bc' : '');
    const goat = (id: string, name: string): string =>
      `<p><span role="button" tabindex="0" id="${id}">Show ${name}</span> <span id="${id}-says"></span></p>`;
    const result = await visit(['tabber'], {
      '/': () => {
        loads++;
        return page(
          `<main><h1>Pick a goat</h1>${goat('a', 'Berta')}${goat('b', 'Hugo')}${goat('c', 'Wilma')}</main>
<script>
  for (const id of ['a', 'b', 'c']) {
    const button = document.getElementById(id);
    button.onclick = () => { document.getElementById(id + '-says').textContent += 'This one eats hats. '; };
    if (!'${deaf()}'.includes(id)) button.onkeydown = (event) => { if (event.key === 'Enter') button.click(); };
  }
</script>`,
          { head: '<style>:focus { outline: 4px solid #a00 }</style>' },
        );
      },
    });
    const { targets, severity } = result.finding('tabber', 'click-only-control');
    assert.deepEqual([targets.map((target) => target.selector), severity], [['#b'], 'friction'], result.summary);
  });

  it('The Night Owl measures the words that people see, and not hidden ones in front of them', async () => {
    const result = await visit(['night-owl'], {
      '/': page(
        `<main><h1>Goats</h1>
<p><span hidden style="color: #000; background: #fff">Note:</span> Your appointment starts tomorrow at nine.</p></main>`,
        {
          head: `<style>body { background: #fff; color: #000 } p { color: #000 }
@media (prefers-color-scheme: dark) { body { background: #000; color: #fff } }</style>`,
        },
      ),
    });
    assert.deepEqual(result.rules('night-owl'), ['unreadable-dark'], result.summary);
  });

  it('The Assistant counts a word once for every time that it is there', async () => {
    const result = await visit(['assistant'], {
      '/': page(`<main><h1>Who plays whom</h1><p>Ada Ben Cal Dee Eli Fay</p><div id="list"></div></main>
<script>
  const names = ['Ada', 'Ben', 'Cal', 'Dee', 'Eli', 'Fay'];
  names.forEach((one, i) => names.slice(i + 1).forEach((other) => {
    document.getElementById('list').append(Object.assign(document.createElement('p'), { textContent: one + ' plays ' + other }));
  }));
</script>`),
    });
    assert.deepEqual(result.rules('assistant'), ['ai-misses-content'], result.summary);
  });

  it('The Calm One does not mind a movement that it asked for', async () => {
    const result = await visit(['calm-one'], {
      '/': page(
        `<main>${STORY}<button id="go">Play animation</button><div id="goat"></div></main>
<script>
  const goat = document.getElementById('goat');
  const go = document.getElementById('go');
  go.onclick = () => {
    const isOn = goat.classList.toggle('walks');
    go.textContent = isOn ? 'Pause animation' : 'Play animation';
  };
</script>`,
        {
          head: `<style>#goat { width: 300px; height: 100px; background: #753 }
.walks { animation: walk 2s linear infinite alternate } @keyframes walk { to { transform: translateX(400px) } }</style>`,
        },
      ),
    });
    assert.deepEqual(result.rules('calm-one'), [], result.summary);
  });
});
