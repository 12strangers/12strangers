/**
 * Pages that do nothing wrong. All twelve strangers come by, and nobody may complain.
 *
 * The bookshop does what real sites do: it reveals things on scroll, rotates
 * quotes, asks about cookies a little late, follows dark mode, opens dialogs and
 * talks to analytics. It only does all of it properly.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { STRANGERS } from '../../src/strangers/index.ts';
import { fakeInternet, page, type Result, type Route, visit } from '../helpers/site.ts';

const EVERYONE = STRANGERS.map((stranger) => stranger.id);

const internet = () =>
  fakeInternet({
    'www.googletagmanager.com': "document.cookie = '_ga=GA1.1.1.1; path=/'; window.gtag = () => {};",
  });

/** `speechless` came for the words, and there were none. */
function nobodyComplains(result: Result, speechless: string[] = []): void {
  assert.equal(result.page.visits.length, 12);
  for (const { id, verdict, headline, findings } of result.page.visits) {
    assert.deepEqual(
      findings.map((finding) => finding.rule),
      [],
      `${id} complains.\n${result.summary}`,
    );
    assert.equal(verdict, speechless.includes(id) ? 'unsure' : 'got-in', result.summary);
    if (speechless.includes(id)) assert.match(headline, /there is not a word on this page/);
  }
}

const LETTERS = [
  ['A book with a past', 'Mine came with a pressed flower on page 212 and a phone number on page 213.', 'Ada'],
  ['Honest descriptions', 'They wrote "smells of soup". It does, and I would buy it again.', 'Bruno'],
  ['Found after years', 'I had looked for this edition since school. It stood between two cookbooks.', 'Chioma'],
];

const BOOKS = [
  ['The Lighthouse Cookbook', 'Forty recipes for one pan and a strong wind. The page with the pancakes sticks.'],
  ['A Field Guide to Clouds', 'Someone has ticked off all of them but one. We would like to know which day that was.'],
  ['Letters Nobody Sent', 'A novel in envelopes. The last one is still closed, and it should stay that way.'],
];

const icon = (path: string): string =>
  `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}" stroke="currentColor" fill="none"/></svg>`;
const picture = (color: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="${color}"/></svg>`;

const BOOKSHOP: Record<string, Route> = {
  '/': page(
    `<a class="skip" href="#content">Skip to content</a>
<header class="top">
  <a href="/" class="logo"><img src="/logo.svg" alt="Second Page, home" width="60" height="30"></a>
  <nav aria-label="Main"><ul class="menu">
    <li><a href="/books">Books</a><ul><li><a href="/books/old">Older than you</a></li><li><a href="/books/odd">Odd sizes</a></li></ul></li>
    <li><a href="/sell">Sell us yours</a></li>
  </ul></nav>
  <button type="button" id="find" aria-label="Search" aria-haspopup="dialog">${icon('M10 4a6 6 0 1 0 0 12a6 6 0 0 0 0-12M15 15l6 6')}</button>
  <div role="group" aria-label="Colors"><button type="button" data-theme="light">Light</button><button type="button" data-theme="dark">Dark</button></div>
</header>
<main id="content">
  <section class="hero"><h1>Books that have been read</h1><p>Eleven thousand of them, in an old tram depot, sorted by a system that only Marta understands.</p></section>
  <section class="reveal"><h2>How it works</h2><p>You tell us what you liked, and we send you something else. If it is wrong, you send it back and tell us why. Marta takes notes.</p></section>
  <section aria-labelledby="new" class="reveal"><h2 id="new">In this week</h2><ul class="cards">${BOOKS.map(
    ([title, text], i) =>
      `<li class="card"><img src="/book-${i + 1}.svg" alt="The cover of ${title}" width="320" height="200" loading="lazy"><h3>${title}</h3><p>${text}</p><button type="button" class="add" data-title="${title}" aria-label="Add ${title} to the basket">Add</button></li>`,
  ).join('')}</ul><p role="status" id="basket"></p></section>
  <section class="letters" aria-roledescription="carousel" aria-label="Letters from readers">${LETTERS.map(
    ([title, text, name], i) =>
      `<figure class="letter${i === 0 ? ' on' : ''}"><h2>${title}</h2><blockquote>${text}</blockquote><figcaption>${name}</figcaption></figure>`,
  ).join('')}</section>
  <section class="later"><h2>Questions</h2>
    <details><summary>Do you take books from my attic?</summary><p>Yes, as long as nothing in them is alive.</p></details>
    <details><summary>Can I reserve a book?</summary><p>For three days. After that, Marta starts reading it.</p></details>
    <div class="scroller" role="region" aria-label="Opening hours" tabindex="0"><table><tr><th>Day</th><th>Morning</th><th>Afternoon</th><th>Evening</th></tr><tr><td>Friday</td><td>nine to twelve</td><td>one to six</td><td>until the last page</td></tr></table></div>
  </section>
  <section class="later"><h2>Write to us</h2><form method="post" action="/letters">
    <p><label>Your name <input name="name" autocomplete="name" required></label></p>
    <p><label>Email <input type="email" name="email" autocomplete="email" required></label></p>
    <p><label>What did you like last? <textarea name="text" rows="3"></textarea></label></p>
    <button>Send the letter</button></form>
    <iframe title="The way to the tram depot" src="/map" width="320" height="180" loading="lazy"></iframe></section>
</main>
<footer><p>Second Page, Depot Lane 3. The tram no longer stops here, but the bell still works.</p><a href="/privacy">Privacy policy</a> <a href="/cookies">Cookie policy</a></footer>
<shop-chat></shop-chat>
<dialog id="finder" aria-label="Search"><form method="dialog"><label>Title or first line <input type="search" name="q"></label> <button type="button" id="close">Close</button></form></dialog>
<script src="/shop.js" defer></script>`,
    {
      title: 'Second Page, used books',
      head: '<meta name="color-scheme" content="light dark">\n<link rel="stylesheet" href="/shop.css">',
    },
  ),
  '/map': page('<p>From the station, follow the old rails until they end.</p>'),
  '/logo.svg': picture('#c63'),
  '/book-1.svg': picture('#9bc'),
  '/book-2.svg': picture('#bc9'),
  '/book-3.svg': picture('#cb9'),
  '/robots.txt': 'User-agent: *\nDisallow: /basket\n',
  '/shop.css': `
:root { --paper: #fffdf8; --ink: #2b2118; --line: #b9ab9b; --accent: #8a3b12 }
:root[data-theme="dark"] { --paper: #17120e; --ink: #f3e9dc; --line: #5c4d3e; --accent: #ffb38a }
body { margin: 0; background: var(--paper); color: var(--ink); font: 18px/1.6 Georgia, serif }
a { color: var(--accent) } img, iframe { max-width: 100% } main, footer { padding: 16px; max-width: 1000px; margin: auto }
:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px }
.skip { position: absolute; top: 0; left: 0; z-index: 9; padding: 12px; background: var(--paper); transform: translateY(-110%) } .skip:focus { transform: none }
.top { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; padding: 8px 16px; background: var(--paper); border-bottom: 1px solid var(--line) }
@media (min-height: 500px) { .top { position: sticky; top: 0; z-index: 5 } html { scroll-padding-top: 90px } }
.menu, .menu ul, .cards { list-style: none; margin: 0; padding: 0 } .menu > li { position: relative; display: inline-block; padding: 6px }
.menu ul { position: absolute; background: var(--paper); border: 1px solid var(--line); padding: 8px; width: 160px; opacity: 0; visibility: hidden; transition: opacity .2s, visibility .2s }
.menu li:hover > ul, .menu li:focus-within > ul { opacity: 1; visibility: visible }
.hero { padding: 40px 16px; background: linear-gradient(#40291a, #6b3f22); color: #fff }
.reveal { opacity: 0; transform: translateY(24px); transition: opacity .6s, transform .6s } .reveal.seen { opacity: 1; transform: none }
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(260px, 100%), 1fr)); gap: 20px }
.letters { position: relative; min-height: 260px } .letter { position: absolute; inset: 0; margin: 0; opacity: 0; visibility: hidden; transition: opacity .4s, visibility .4s } .letter.on { opacity: 1; visibility: visible }
.later { content-visibility: auto; contain-intrinsic-size: auto 500px } .scroller { overflow-x: auto } .scroller table { min-width: 560px } td, th { padding: 6px 12px; text-align: left }
button, input, textarea { font: inherit; color: inherit; background: var(--paper); border: 1px solid var(--line); padding: 6px 10px; max-width: 100%; box-sizing: border-box } button[aria-pressed="true"] { border-color: currentColor }
dialog { background: var(--paper); color: var(--ink) }
.consent { position: fixed; inset: auto 0 0; z-index: 8; background: var(--paper); border-top: 1px solid var(--line); padding: 12px 16px }
@media (prefers-reduced-motion: reduce) { *, ::before, ::after { transition-duration: .01ms !important; animation-duration: .01ms !important } .reveal { opacity: 1; transform: none } }`,
  '/shop.js': `
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const root = document.documentElement;
const themes = document.querySelectorAll('[data-theme]:not(html)');
const paint = (theme) => {
  root.dataset.theme = theme;
  for (const button of themes) button.setAttribute('aria-pressed', String(button.dataset.theme === theme));
};
for (const button of themes) button.addEventListener('click', () => paint(button.dataset.theme));
paint(matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) if (entry.isIntersecting) entry.target.classList.add('seen');
});
for (const part of document.querySelectorAll('.reveal')) observer.observe(part);

const letters = [...document.querySelectorAll('.letter')];
let open = 0;
if (!calm)
  setInterval(() => {
    letters[open].classList.remove('on');
    open = (open + 1) % letters.length;
    letters[open].classList.add('on');
  }, 2600);

let books = 0;
for (const button of document.querySelectorAll('.add'))
  button.addEventListener('click', () => {
    books++;
    window.gtag?.('event', 'add_to_cart');
    const message = document.createElement('span');
    message.textContent = button.dataset.title + ' is in your basket, together with ' + (books - 1) + ' other books.';
    document.getElementById('basket').replaceChildren(message);
  });

const finder = document.getElementById('finder');
document.getElementById('find').addEventListener('click', () => finder.showModal());
document.getElementById('close').addEventListener('click', () => finder.close());

customElements.define('shop-chat', class extends HTMLElement {
  connectedCallback() {
    const shadow = this.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<style>div { position: fixed; right: 12px; bottom: 12px; z-index: 6 } p { background: #fff; color: #222; padding: 12px; border: 1px solid #999 } button { font: inherit; padding: 8px 14px; background: #8a3b12; color: #fff; border: 0 } button:focus-visible { outline: 3px solid #06c; outline-offset: 2px }</style><div><p hidden role="status">Marta is reading. She answers at the end of the chapter.</p><button type="button" aria-expanded="false">Chat</button></div>';
    const button = shadow.querySelector('button');
    button.addEventListener('click', () => {
      const text = shadow.querySelector('p');
      text.hidden = !text.hidden;
      button.setAttribute('aria-expanded', String(!text.hidden));
    });
  }
});

const count = () => document.head.append(Object.assign(document.createElement('script'), { async: true, src: 'https://www.googletagmanager.com/gtag/js?id=G-1' }));
const answer = localStorage.getItem('cookies');
if (answer === 'yes') count();
if (!answer)
  setTimeout(() => {
    const banner = document.createElement('div');
    banner.className = 'consent';
    banner.setAttribute('role', 'region');
    banner.setAttribute('aria-label', 'Cookies');
    banner.innerHTML = '<p>May we count your visit with a cookie? It helps us to see which shelves people look for.</p><button type="button">Accept</button> <button type="button">Reject</button>';
    const [yes, no] = banner.querySelectorAll('button');
    yes.onclick = () => { localStorage.setItem('cookies', 'yes'); banner.remove(); count(); };
    no.onclick = () => { localStorage.setItem('cookies', 'no'); banner.remove(); };
    document.body.prepend(banner);
  }, 700);`,
};

const TOGGLE = `<script>
  document.getElementById('hours').addEventListener('click', (event) => {
    const times = document.getElementById('times');
    times.hidden = !times.hidden;
    event.currentTarget.setAttribute('aria-expanded', String(!times.hidden));
  });
</script>`;

describe('good pages', { concurrency: 2 }, () => {
  it('lets all twelve into a shop that does everything properly', async () => {
    const result = await visit(EVERYONE, BOOKSHOP, { fakeInternet: internet() });
    assert.ok(result.page.normal.tried.length >= 6, result.summary);
    nobodyComplains(result);
  });

  it('lets all twelve into a page of thirty words', async () => {
    const result = await visit(EVERYONE, {
      '/': page(`<main><h1>We are moving</h1>
<p>The shop is closed until the first of March. The cat has moved already and likes the new window.</p>
<p>Write to <a href="mailto:hello@shop.example">hello@shop.example</a>.</p></main>`),
    });
    nobodyComplains(result);
  });

  it('has no complaint about a page with nothing but a film, and does not praise its text either', async () => {
    const result = await visit(EVERYONE, {
      '/': page(
        `<main><h1 class="for-readers">Harbor, a film without words</h1>
<video controls preload="none" poster="/harbor.svg" width="960" height="540" src="/harbor.mp4" aria-label="Harbor, 12 minutes, no speech"></video></main>`,
        {
          head: '<style>body { margin: 0; background: #111 } video { display: block; max-width: 100%; height: auto; margin: auto } .for-readers { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%) }</style>',
        },
      ),
      '/harbor.svg': picture('#246'),
      '/harbor.mp4': { status: 206, body: Buffer.alloc(2000), headers: { 'content-range': 'bytes 0-1999/2000' } },
    });
    nobodyComplains(result, ['translator', 'listener', 'magnifier', 'assistant', 'night-owl']);
  });

  it('lets all twelve into a page in German', async () => {
    const result = await visit(EVERYONE, {
      '/': page(
        `<main><h1>Fahrradwerkstatt am Hafen</h1>
<p>Morgens bringen, abends abholen. Die meisten Reparaturen dauern keinen Tag, und bevor es teuer wird, rufen wir an.</p>
<h2>Donnerstagabend</h2><p>Dann bleibt die Tür bis neun Uhr offen. Es gibt Kaffee, Werkzeug und jemanden, der weiß, wie man einen Schlauch flickt.</p>
<button type="button" id="hours" aria-expanded="false">Öffnungszeiten anzeigen</button><p id="times" hidden>Dienstag bis Samstag, von acht bis achtzehn Uhr.</p>
<form method="post" action="/brief"><p><label>Vor- und Nachname <input name="name" autocomplete="name"></label></p><p><label>E-Mail-Adresse <input type="email" name="email" autocomplete="email"></label></p><button>Nachricht senden</button></form></main>
<footer><a href="/datenschutz">Datenschutzerklärung</a> <a href="/impressum">Impressum</a></footer>${TOGGLE}`,
        { lang: 'de', title: 'Fahrradwerkstatt am Hafen' },
      ),
    });
    assert.equal(result.page.normal.tried.length, 1, result.summary);
    nobodyComplains(result);
  });

  it('lets all twelve into a page in Japanese', async () => {
    const result = await visit(EVERYONE, {
      '/': page(
        `<main><h1>港のそばの自転車屋</h1>
<p>朝に自転車を持ってきていただければ、夕方にはお返しできます。ほとんどの修理は一日もかかりません。高くなりそうなときは、先にお電話します。</p>
<h2>木曜日の夜</h2><p>木曜日は夜九時まで開いています。コーヒーを飲みながら、パンクの直し方をお見せします。</p>
<button type="button" id="hours" aria-expanded="false">営業時間を見る</button><p id="times" hidden>火曜日から土曜日まで、朝八時から夕方六時まで。</p></main>
<footer><a href="/privacy">プライバシーポリシー</a></footer>${TOGGLE}`,
        { lang: 'ja', title: '港の自転車屋' },
      ),
    });
    assert.equal(result.page.normal.tried.length, 1, result.summary);
    nobodyComplains(result);
  });

  it('lets all twelve into a page in Arabic, from right to left', async () => {
    const result = await visit(EVERYONE, {
      '/': page(
        `<header><a href="/">الميناء</a> <nav aria-label="القائمة"><a href="/repair">التصليح</a> <a href="/rent">الإيجار</a></nav></header>
<main><h1>ورشة الدراجات بجانب الميناء</h1>
<p>أحضر دراجتك في الصباح واستلمها في المساء. معظم الإصلاحات تستغرق أقل من يوم، ونتصل بك قبل أن يصبح الأمر مكلفا.</p>
<h2>مساء الخميس</h2><p>نبقى مفتوحين حتى التاسعة، نصنع القهوة ونعلم من يسأل كيف يصلح إطارا مثقوبا.</p>
<div class="wide"><table><tr><th>اليوم</th><th>الصباح</th><th>المساء</th><th>الملاحظات</th></tr><tr><td>الخميس</td><td>من الثامنة</td><td>حتى التاسعة</td><td>القهوة مجانية</td></tr></table></div>
<button type="button" id="hours" aria-expanded="false">عرض ساعات العمل</button><p id="times" hidden>من الثلاثاء إلى السبت، من الثامنة صباحا حتى السادسة مساء.</p></main>${TOGGLE}`,
        {
          lang: 'ar',
          html: 'dir="rtl"',
          title: 'ورشة الدراجات',
          head: '<style>header { display: flex; flex-wrap: wrap; gap: 16px } .wide { overflow-x: auto } .wide table { min-width: 600px }</style>',
        },
      ),
    });
    assert.equal(result.page.normal.tried.length, 1, result.summary);
    nobodyComplains(result);
  });
});
