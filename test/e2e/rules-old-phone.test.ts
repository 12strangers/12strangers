/** The Old Phone has a slow processor and 1.6 Mbit/s. A megabyte takes it about five seconds. */

import assert from 'node:assert/strict';
import { availableParallelism } from 'node:os';
import { describe, it } from 'node:test';
import { page, type Reply, visit } from '../helpers/site.ts';

const filler = (megabytes: number): Buffer => Buffer.alloc(megabytes * 1e6, 'the quick brown fox jumps over it all\n');
const script = (megabytes: number, code = ''): Buffer =>
  Buffer.concat([Buffer.from(`${code}\n/*`), filler(megabytes), Buffer.from('*/')]);
const picture = (megabytes: number): Reply => ({
  headers: { 'content-type': 'image/svg+xml' },
  body: Buffer.concat([
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#9bc"/></svg><!--',
    ),
    filler(megabytes),
    Buffer.from('-->'),
  ]),
});

const FERRY = `<h1>The ferry to the island</h1>
<p>It leaves when the captain has finished her coffee, usually around nine. Bring a jacket, also in August.</p>
<p>Bicycles travel for free. Horses need an appointment.</p>`;
const TIMES = `<button type="button" id="ask" aria-expanded="false">Show the way back</button><p id="times" hidden>The last boat leaves at six.</p>`;
const OPEN_TIMES = `document.getElementById('ask').onclick = (event) => {
  const times = document.getElementById('times');
  times.hidden = !times.hidden;
  event.currentTarget.setAttribute('aria-expanded', String(!times.hidden));
};`;

// Several slow phones at once are too much for a small computer, and then they rightly say nothing.
describe('The Old Phone', { concurrency: availableParallelism() < 8 ? 1 : 4 }, () => {
  // The slowest page goes first, so that the others do not wait for it at the end.
  it('does not call a game slow because no word appears', async () => {
    const result = await visit(['old-phone'], {
      '/': page(
        `<canvas id="game" width="900" height="600"></canvas>
<script>const pen = document.getElementById('game').getContext('2d'); pen.fillStyle = '#2a6'; pen.fillRect(0, 0, 900, 600);</script>`,
        { head: '<script src="/engine.js"></script>' },
      ),
      '/engine.js': script(1.7),
    });
    assert.deepEqual(result.rules('old-phone'), [], result.summary);
  });

  it('waits for a script that holds back the first line', async () => {
    const result = await visit(['old-phone'], {
      '/': page(FERRY, { head: '<script src="/app.js"></script>' }),
      '/app.js': script(1.7),
    });
    assert.deepEqual(result.rules('old-phone'), ['slow-to-show'], result.summary);
    const finding = result.finding('old-phone', 'slow-to-show');
    assert.equal(finding.severity, 'friction');
    const seconds = Number(/They waited ([\d.]+) seconds for the first line/.exec(finding.title)?.[1]);
    // 1.7 MB take nine seconds, whatever this computer is busy with.
    assert.ok(seconds >= 9 && seconds < 15, finding.title);
    assert.match(finding.facts.find((fact) => fact.label === 'Came first')?.value ?? '', /^1\.7 MB, .*\/app\.js$/);
    assert.equal(finding.exhibits[0]?.kind, 'compare');
  });

  it('pays for a picture that weighs more than the page', async () => {
    const result = await visit(['old-phone'], {
      '/': page(`${FERRY}<img alt="The ferry at its pier" width="600" height="400" src="/ferry.svg">`),
      '/ferry.svg': picture(5.6),
    });
    assert.deepEqual(result.rules('old-phone'), ['heavy-page'], result.summary);
    const finding = result.finding('old-phone', 'heavy-page');
    assert.equal(finding.severity, 'friction');
    assert.match(finding.title, /^The page weighs 5\.6 MB\. On their connection that takes about (29|30) seconds\.$/);
  });

  it('waits for a page that shows its text together with the last picture', async () => {
    const result = await visit(['old-phone'], {
      '/': page(`${FERRY}<main style="opacity: 0">${FERRY.repeat(20)}</main>
<img alt="The ferry at its pier" width="600" height="400" src="/ferry.svg">
<script>addEventListener('load', () => { document.querySelector('main').style.opacity = 1; });</script>`),
      '/ferry.svg': picture(1.6),
    });
    assert.deepEqual(result.rules('old-phone'), [], result.summary);
    assert.equal(result.of('old-phone').verdict, 'got-in', result.summary);
  });

  it('taps a button that is not ready yet', async () => {
    const result = await visit(['old-phone'], {
      '/': page(`${FERRY}${TIMES}<script defer src="/app.js"></script>`),
      '/app.js': script(1.3, OPEN_TIMES),
    });
    assert.deepEqual(result.rules('old-phone'), ['lost-tap'], result.summary);
    const finding = result.finding('old-phone', 'lost-tap');
    assert.equal(finding.severity, 'friction');
    assert.match(
      finding.title,
      /^They could see "Show the way back" and tapped it, but it ignored them for [\d.]+ seconds\.$/,
    );
    assert.equal(finding.targets[0]?.selector, '#ask');
  });

  it('waits for a button that is switched off until it works', async () => {
    const result = await visit(['old-phone'], {
      '/': page(`${FERRY}${TIMES.replace('id="ask"', 'id="ask" disabled')}<script defer src="/app.js"></script>`),
      '/app.js': script(1.3, `${OPEN_TIMES}\ndocument.getElementById('ask').disabled = false;`),
    });
    assert.equal(result.page.normal.tried.length, 1, result.summary);
    assert.deepEqual(result.rules('old-phone'), [], result.summary);
  });

  it('gets along with a page that loads the heavy things later', async () => {
    const photos = Array.from(
      { length: 5 },
      (_, i) =>
        `<h2>Day ${i + 1}</h2><div style="height: 1300px"></div><img alt="The sea on day ${i + 1}" loading="lazy" width="600" height="400" src="/day-${i + 1}.svg">`,
    ).join('');
    const result = await visit(['old-phone'], {
      // The buttons work from the start, and the pictures wait until somebody scrolls to them.
      '/': page(`${FERRY}${TIMES}<details><summary>Can I bring my dog?</summary><p>Yes. Dogs get a biscuit.</p></details>
<script>${OPEN_TIMES}</script>${photos}<script defer src="/extras.js"></script>`),
      '/extras.js': script(0.6),
      ...Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`/day-${i + 1}.svg`, picture(1.2)])),
    });
    assert.deepEqual(
      result.page.normal.tried.map((target) => target.name),
      ['Show the way back', 'Can I bring my dog?'],
    );
    assert.deepEqual(result.rules('old-phone'), [], result.summary);
    assert.equal(result.of('old-phone').verdict, 'got-in');
  });
});
