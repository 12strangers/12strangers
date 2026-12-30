/** The Firewalled is on a network where Google, YouTube and social sites never answer. */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fakeInternet, page, visit } from '../helpers/site.ts';

const internet = () =>
  fakeInternet({
    'fonts.googleapis.com': { contentType: 'text/css', body: '' },
    'www.googletagmanager.com': 'window.dataLayer = [];',
    'www.google.com': 'window.grecaptcha = { ready: (then) => then() };',
    'www.recaptcha.net': 'window.grecaptcha = { ready: (then) => then() };',
    'www.youtube.com': { contentType: 'text/html', body: '<p>A video</p>' },
  });

const FONT = 'https://fonts.googleapis.com/css2?family=Lora';
const TOUR = 'https://www.youtube.com/embed/tour';

const MUSEUM = `<h1>The museum of lost gloves</h1>
<p>We have 4,212 single gloves, sorted by the place where somebody found them. You may take one home if you bring its partner.</p>
<p>The oldest glove is from 1911. It was found in a piano.</p>`;

const LETTER = `<form method="post" action="/letters"><label>Your name <input name="from"></label>
<label>What did you lose? <textarea name="text"></textarea></label><div class="g-recaptcha" data-sitekey="1"></div><button>Send</button></form>`;

describe('The Firewalled', { concurrency: 4 }, () => {
  it('looks at a white screen while the page waits for a font', async () => {
    const result = await visit(
      ['firewalled'],
      { '/': page(MUSEUM, { head: `<link rel="stylesheet" href="${FONT}">` }) },
      { fakeInternet: internet() },
    );
    assert.deepEqual(result.rules('firewalled'), ['waits-on-blocked-host'], result.summary);
    const finding = result.finding('firewalled', 'waits-on-blocked-host');
    assert.equal(finding.severity, 'blocker');
    assert.equal(finding.title, 'They looked at a white screen while the page waited for fonts.googleapis.com.');
    assert.equal(finding.exhibits[0]?.kind, 'compare');
    assert.equal(result.of('firewalled').verdict, 'turned-away');
  });

  it('cannot send the form or watch the video', async () => {
    const result = await visit(
      ['firewalled'],
      {
        '/': page(`${MUSEUM}<iframe title="A walk through the museum" width="560" height="315" src="${TOUR}"></iframe>
${LETTER}<script async defer src="https://www.google.com/recaptcha/api.js"></script>`),
      },
      { fakeInternet: internet() },
    );
    assert.deepEqual(result.rules('firewalled'), ['captcha-wall', 'empty-frame'], result.summary);
    assert.equal(result.finding('firewalled', 'captcha-wall').severity, 'friction');
    const frame = result.finding('firewalled', 'empty-frame');
    assert.equal(frame.severity, 'note');
    assert.equal(frame.title, 'There is an empty box where www.youtube.com should be.');
    assert.deepEqual(
      frame.targets.map((target) => target.name),
      ['A walk through the museum'],
    );
  });

  it('gets by when the page has thought of them', async () => {
    const result = await visit(
      ['firewalled'],
      {
        '/': page(
          `<form role="search" action="/find"><label>Search <input name="q"></label><button>Find</button></form>
${MUSEUM}
<button type="button" id="play" style="width: 560px; height: 315px">Play a walk through the museum, on YouTube</button>
<iframe title="How to find us" width="400" height="200" src="/map"></iframe>
${LETTER}
<script async defer src="https://www.recaptcha.net/recaptcha/api.js"></script>
<script>
  // The player only comes when somebody asks for it.
  document.getElementById('play').onclick = (event) => {
    const player = Object.assign(document.createElement('iframe'), { title: 'A walk', width: 560, height: 315, src: '${TOUR}' });
    event.currentTarget.replaceWith(player);
  };
</script>`,
          {
            // The font is a bonus: it loads for "print" and is used once it is there.
            head: `<link rel="stylesheet" href="${FONT}" media="print" onload="this.media = 'all'">
<script async src="https://www.googletagmanager.com/gtag/js?id=G-1"></script>`,
          },
        ),
        '/map': page('<p>Two streets behind the station.</p>'),
      },
      { fakeInternet: internet() },
    );
    assert.deepEqual(result.rules('firewalled'), [], result.summary);
    assert.equal(result.of('firewalled').verdict, 'got-in');
  });

  it('does not wait for words on a page that has none', async () => {
    const result = await visit(
      ['firewalled'],
      {
        '/': page(
          `<canvas id="game" width="900" height="600"></canvas>
<script>const pen = document.getElementById('game').getContext('2d'); pen.fillStyle = '#2a6'; pen.fillRect(0, 0, 900, 600);</script>`,
          { head: `<link rel="stylesheet" href="${FONT}">` },
        ),
      },
      { fakeInternet: internet() },
    );
    assert.deepEqual(result.rules('firewalled'), [], result.summary);
  });
});
