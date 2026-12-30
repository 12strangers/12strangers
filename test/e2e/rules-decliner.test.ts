/** The Decliner says no to cookies, comes back once and looks at what loads. */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fakeInternet, page, type Route, visit } from '../helpers/site.ts';

const internet = () =>
  fakeInternet({
    // Google's tag asks for the state of consent before it stores or sends anything.
    'www.googletagmanager.com': `
      const allowed = window.consent !== 'denied';
      if (allowed) document.cookie = '_ga=GA1.1.1234.5678; path=/; max-age=63072000';
      new Image().src = 'https://www.google-analytics.com/g/collect?v=2&tid=G-1&gcs=' + (allowed ? 'G111' : 'G100');`,
    'www.google-analytics.com': { contentType: 'image/gif', body: '' },
    'static.hotjar.com': 'window.hj = () => {};',
    'plausible.io': '/* counts visits without cookies */',
  });

const load = (address: string): string =>
  `document.head.append(Object.assign(document.createElement('script'), { async: true, src: '${address}' }));`;
const ANALYTICS = load('https://www.googletagmanager.com/gtag/js?id=G-1');
const HOTJAR = load('https://static.hotjar.com/c/hotjar-1.js');

const site = (rest: string, lang = 'en'): Record<string, Route> => ({
  '/': page(
    `<main><h1>Goats that mow your lawn</h1>
<p>Four goats arrive on Monday and leave when the grass is short. You feed them nothing, they say thank you in their own way.</p>
<p>They have eaten one hat so far. It was a nice hat, and we have paid for it.</p></main>
<footer><a href="/cookies">Cookie policy</a> <a href="/privacy">Privacy policy</a></footer>
${rest}`,
    {
      lang,
      head: '<style>.bar { position: fixed; inset: auto 0 0; background: #fff; border-top: 1px solid #333; padding: 16px }</style>',
    },
  ),
});

/** The markup that OneTrust leaves in a page. */
const ONETRUST = `<div id="onetrust-consent-sdk"><div id="onetrust-banner-sdk" class="bar" role="region" aria-label="Cookie banner">
  <h2>We value your privacy</h2>
  <p>We use cookies to count visits and to show ads that fit. Read more in our <a href="/cookies">cookie policy</a>.</p>
  <button type="button" id="onetrust-pc-btn-handler">Cookies Settings</button>
  <button type="button" id="onetrust-reject-all-handler">Reject All</button>
  <button type="button" id="onetrust-accept-btn-handler">Accept All Cookies</button>
</div></div>`;

/** Remembers the answer and closes the banner. `onYes` is what may load after a yes. */
const answers = (onYes: string, remembersNo = true): string => `
  const banner = document.getElementById('onetrust-banner-sdk');
  const accepted = () => { ${onYes} };
  if (localStorage.answer === 'yes') accepted();
  document.getElementById('onetrust-accept-btn-handler').onclick = () => {
    localStorage.answer = 'yes';
    banner.remove();
    accepted();
  };
  document.getElementById('onetrust-reject-all-handler').onclick = () => {
    ${remembersNo ? "localStorage.answer = 'no';" : ''}
    banner.remove();
  };
  if (localStorage.answer) banner.remove();`;

describe('The Decliner', { concurrency: 4 }, () => {
  it('notices trackers that load after the no', async () => {
    const tags = `<script>${ANALYTICS}${HOTJAR}${answers('')}</script>`;
    const result = await visit(['decliner'], site(ONETRUST + tags), { fakeInternet: internet() });
    assert.deepEqual(result.rules('decliner'), ['trackers-after-no'], result.summary);
    const finding = result.finding('decliner', 'trackers-after-no');
    assert.equal(finding.severity, 'friction');
    assert.equal(finding.title, 'They pressed "Reject All", and Hotjar and Google Analytics loaded anyway.');
    assert.equal(finding.targets[0]?.selector, '#onetrust-reject-all-handler');
    assert.ok(
      finding.facts.some((fact) => fact.label === 'Cookies' && fact.value === '_ga'),
      result.summary,
    );
  });

  it('notices a banner that forgets the no', async () => {
    const tags = `<script>${answers(ANALYTICS, false)}</script>`;
    const result = await visit(['decliner'], site(ONETRUST + tags), { fakeInternet: internet() });
    assert.deepEqual(result.rules('decliner'), ['banner-stays'], result.summary);
    const finding = result.finding('decliner', 'banner-stays');
    assert.equal(finding.severity, 'friction');
    assert.equal(finding.title, 'They pressed "Reject All", and the page asked again when they came back.');
  });

  it('notices a banner without a no', async () => {
    // Cookiebot, set up so that the no is one level deeper.
    const banner = `<div id="CybotCookiebotDialog" class="bar" role="dialog" aria-label="This website uses cookies">
<p>This website uses cookies. We share information about your use of our site with our analytics partners.</p>
<button type="button" id="CybotCookiebotDialogBodyLevelButtonCustomize">Customize</button>
<button type="button" id="CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll" onclick="this.parentElement.remove()">Allow all</button></div>`;
    const result = await visit(['decliner'], site(banner), { fakeInternet: internet() });
    assert.deepEqual(result.rules('decliner'), ['no-way-to-say-no'], result.summary);
    const finding = result.finding('decliner', 'no-way-to-say-no');
    assert.equal(finding.severity, 'friction');
    assert.equal(finding.title, 'The banner has "Allow all" but no "no", only "Customize".');
  });

  it('calls it a wall when a banner without a no fills the screen', async () => {
    const wall = `<div class="consent-wall" style="position: fixed; inset: 0; background: #fff; padding: 20%"><h2>Wir schätzen Ihre Privatsphäre</h2>
<p>Wir und unsere 214 Partner verwenden Cookies, um Anzeigen auszuwählen und ihren Erfolg zu messen.</p>
<button type="button" onclick="this.parentElement.remove()">Alle akzeptieren</button> <button type="button">Einstellungen</button></div>`;
    const result = await visit(['decliner'], site(wall, 'de'), { fakeInternet: internet() });
    assert.deepEqual(result.rules('decliner'), ['no-way-to-say-no'], result.summary);
    const finding = result.finding('decliner', 'no-way-to-say-no');
    assert.equal(finding.severity, 'blocker');
    assert.equal(finding.title, 'The banner has "Alle akzeptieren" but no "no", only "Einstellungen".');
    assert.equal(result.of('decliner').verdict, 'turned-away');
  });

  it('mentions trackers that nobody asked about', async () => {
    const result = await visit(['decliner'], site(`<script>${ANALYTICS}</script>`), { fakeInternet: internet() });
    assert.deepEqual(result.rules('decliner'), ['never-asked'], result.summary);
    const finding = result.finding('decliner', 'never-asked');
    assert.equal(finding.severity, 'note');
    assert.equal(finding.title, 'Nobody asked, and Google Analytics loaded anyway.');
    assert.equal(result.of('decliner').verdict, 'got-in');
  });

  it('is content when the no is respected', async () => {
    // With consent mode the tag still loads, but it only reports that there was no consent.
    const tags = `<script>window.consent = localStorage.answer === 'yes' ? 'granted' : 'denied';${ANALYTICS}${answers(HOTJAR)}</script>`;
    const result = await visit(['decliner'], site(ONETRUST + tags), { fakeInternet: internet() });
    assert.deepEqual(result.rules('decliner'), [], result.summary);
    assert.equal(result.of('decliner').headline, 'Said no, and the page respected it.');
  });

  it('finds a banner that comes late, hides in a shadow root and needs a second press', async () => {
    const banner = `<div id="usercentrics-root"></div>
<script>
  if (!localStorage.answer)
    setTimeout(() => {
      const root = document.getElementById('usercentrics-root');
      const shadow = root.attachShadow({ mode: 'open' });
      shadow.innerHTML = '<div style="position: fixed; inset: auto 0 0; background: #fff; padding: 16px"><p>We use cookies and similar technologies to understand how the goats are found.</p><button type="button" class="no">Deny</button> <button type="button" class="yes">Accept all</button></div>';
      const close = (answer) => { localStorage.answer = answer; root.remove(); };
      shadow.querySelector('.yes').onclick = () => { close('yes'); ${ANALYTICS} };
      // The code behind the buttons arrives after the buttons.
      let presses = 0;
      shadow.querySelector('.no').onclick = () => { if (++presses > 1) close('no'); };
    }, 800);
</script>`;
    const result = await visit(['decliner'], site(banner), { fakeInternet: internet() });
    assert.deepEqual(result.rules('decliner'), [], result.summary);
    assert.equal(result.of('decliner').headline, 'Said no, and the page respected it.');
  });

  it('does not take a newsletter, a changed policy or a cookie-free counter for a cookie banner', async () => {
    const others = `<div id="letter" class="bar" role="dialog" aria-label="Newsletter">
<h2>Goat news</h2><p>One letter a month. When you sign up, you accept our <a href="/privacy">privacy policy</a>.</p>
<input type="email" aria-label="Email"> <button type="button">Sign up</button> <button type="button" onclick="this.parentElement.remove()">No thanks</button></div>
<div class="bar" role="status" style="inset: 0 0 auto">We changed our <a href="/privacy">privacy policy</a> on December 1. <button type="button" onclick="this.parentElement.remove()">OK</button></div>
<script defer src="https://plausible.io/js/script.js"></script>`;
    const result = await visit(['decliner'], site(others), { fakeInternet: internet() });
    assert.deepEqual(result.rules('decliner'), [], result.summary);
    assert.equal(result.of('decliner').headline, 'Nobody asked about cookies, and no tracker showed up.');
  });

  it('does not claim that there is no way to say no next to a button that it cannot read', async () => {
    const riddle = `<div class="bar" role="dialog" aria-label="Cookies"><p>We use cookies to find out how you like the goats.</p>
<button type="button">Accept all</button> <button type="button">Bäh to the biscuits</button></div>`;
    const result = await visit(['decliner'], site(riddle), { fakeInternet: internet() });
    const { verdict, headline, findings } = result.of('decliner');
    assert.deepEqual([verdict, findings], ['unsure', []], result.summary);
    assert.match(headline, /a button that this tool does not understand: "Bäh to the biscuits"/);
  });

  it('accepts that a film from somebody else needs a yes', async () => {
    const film = `<section id="film"></section><script>
  ${answers('')}
  // Whoever says no gets an explanation in place of the film and the two paragraphs below it.
  document.getElementById('film').innerHTML = localStorage.answer === 'no'
    ? '<h2>The goats at work</h2><p>This film comes from another company and needs your consent to cookies. You can give it in the settings.</p>'
    : '<h2>The goats at work</h2><p>Watch Hannelore, Trudi, Ursel and Bertha clear a slope of brambles in under three hours.</p><p>Nobody was paid, except for one apple each, and the film was made on a phone by our neighbor.</p>';
</script>`;
    const result = await visit(['decliner'], site(ONETRUST + film), { fakeInternet: internet() });
    assert.deepEqual(result.rules('decliner'), [], result.summary);
    assert.equal(result.of('decliner').verdict, 'got-in', result.summary);
  });
});
