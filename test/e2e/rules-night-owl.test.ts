/** The Night Owl keeps dark mode on. Light and dark have to change together. */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { page, type Route, visit } from '../helpers/site.ts';

/** What Tailwind would write for these classes. */
const TAILWIND = `<style>
  body { margin: 0; font: 18px/1.5 sans-serif }
  .bg-white { background: #fff } .bg-gray-50 { background: #f9fafb }
  .text-gray-900 { color: #111827 } .text-gray-600 { color: #4b5563 }
  .p-6 { padding: 24px }
  @media (prefers-color-scheme: dark) {
    .dark\\:bg-gray-900 { background: #111827 } .dark\\:bg-gray-800 { background: #1f2937 }
    .dark\\:text-white { color: #fff } .dark\\:text-gray-300 { color: #d1d5db }
  }
</style>`;

/** An observatory. With `repaired`, every text has a color for the night. */
const observatory = (repaired: boolean): Record<string, Route> => ({
  '/': page(
    `<div class="bg-white dark:bg-gray-900 p-6"><h1 class="text-gray-900 dark:text-white">Look at the moon with us</h1>
<p class="text-gray-600 dark:text-gray-300">The small observatory on the hill opens on every clear Friday. Bring a warm coat, because the roof is open and the stars do not wait.</p>
<h2 class="text-gray-900${repaired ? ' dark:text-white' : ''}">What you will see</h2>
<p class="text-gray-900${repaired ? ' dark:text-gray-300' : ''}">Craters, two planets and, with some luck, the light of a satellite that crosses the sky in four minutes.</p>
<p class="text-gray-900${repaired ? ' dark:text-gray-300' : ''}">Children see the same things from a ladder.</p></div>`,
    { head: TAILWIND },
  ),
});

describe('The Night Owl', { concurrency: 4 }, () => {
  it('cannot read what kept its color from the day', async () => {
    const result = await visit(['night-owl'], observatory(false));
    assert.deepEqual(result.rules('night-owl'), ['unreadable-dark'], result.summary);
    const finding = result.finding('night-owl', 'unreadable-dark');
    // More than a third of the text is gone.
    assert.equal(finding.severity, 'blocker');
    assert.match(
      finding.title,
      /^They could not read "What you will see".* The text has the color of the background\.$/,
    );
    assert.equal(finding.targets.length, 3);
    assert.match(finding.normally ?? '', /^In light mode the contrast is 1[5-8]\.\d to 1\.$/);
    assert.equal(finding.exhibits[0]?.kind, 'shot');
  });

  it('reads everything once every text has two colors', async () => {
    const result = await visit(['night-owl'], observatory(true));
    assert.deepEqual(result.rules('night-owl'), [], result.summary);
    assert.equal(result.of('night-owl').verdict, 'got-in');
  });

  it('minds neither pictures, a theme switch nor a page that is always light', async () => {
    const result = await visit(['night-owl'], {
      '/': page(
        `<section class="hero"><h1>Look at the moon with us</h1><p>Every clear Friday on the hill.</p></section>
<div role="group" aria-label="Colors"><button type="button" data-theme="light">Light</button> <button type="button" data-theme="dark">Dark</button></div>
<p>Bring a warm coat, because the roof is open and the stars do not wait for anybody.</p>
<aside class="ticket"><p>A paper ticket is always white, also at night. It costs four euros.</p></aside>
<p class="faint">Photo: the moon, taken through a window.</p>
<script>
  const root = document.documentElement;
  const paint = (theme) => {
    root.className = theme;
    for (const button of document.querySelectorAll('[data-theme]')) button.setAttribute('aria-pressed', String(button.dataset.theme === theme));
  };
  for (const button of document.querySelectorAll('[data-theme]')) button.onclick = () => paint(button.dataset.theme);
  paint(matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
</script>`,
        {
          head: `<style>
  body { background: #fff; color: #222; transition: background .2s, color .2s }
  .dark body { background: #0f172a; color: #f1f5f9 }
  .hero { background: linear-gradient(#123, #456); color: #fff; padding: 60px }
  .dark .hero { background: linear-gradient(#012, #234) }
  .ticket { background: #fff; color: #222; padding: 12px }
  .faint { color: #bbb } .dark .faint { color: #333a48 }
</style>`,
        },
      ),
    });
    assert.deepEqual(result.rules('night-owl'), [], result.summary);
  });

  it('blames nobody for text that one of the normal visitors could not read either', async () => {
    // The color of the quote changes with every visit, and sometimes it is a bad one.
    let visits = 0;
    const result = await visit(['night-owl'], {
      '/': () => {
        const color = ++visits === 1 ? '#222' : '#f4f4f4';
        return page(`<h1>A sentence for tonight</h1><p style="color: ${color}">The moon does not shine. It only passes on what it gets from somebody else.</p>
<p>There is another sentence tomorrow, and the day after tomorrow as well.</p>`);
      },
    });
    assert.deepEqual(result.rules('night-owl'), [], result.summary);
  });
});
