/**
 * Builds the project page into site-dist, ready for any static host.
 *
 * Nothing on the page is made up: this sends the twelve to the broken bakery, and the page
 * shows what came back. The complete report of the same visit is in site-dist/example.
 *
 *   npm run site
 *   npm run site -- --page     only writes the page again, after the first time
 */

import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { renderPage } from '../site/page.mjs';
import { openBrowser } from '../src/core/browser.ts';
import { demoInternet, startDemo } from '../src/demo/index.ts';

const root = join(import.meta.dirname, '..');
const out = join(root, 'site-dist');
const window = { width: 1280, height: 800 };

const onlyPage = process.argv.includes('--page');

if (!onlyPage) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'pictures'), { recursive: true });
  console.log('Sending the twelve to the bakery ...');
  execFileSync(process.execPath, [join(root, 'src/cli/main.ts'), 'demo', '--quiet', '--out', join(out, 'example')], {
    cwd: root,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
}
const report = JSON.parse(readFileSync(join(out, 'example/report.json'), 'utf8'));

if (!onlyPage) {
  console.log('Taking the pictures that only this page needs ...');
  const browser = await openBrowser();
  try {
    await Promise.all([visitLikeYou(browser), photographReport(browser, 'light'), photographReport(browser, 'dark')]);
  } finally {
    await browser.close();
  }
}

writeFileSync(join(out, 'index.html'), renderPage(report));
cpSync(join(root, 'assets/fonts'), join(out, 'fonts'), {
  recursive: true,
  filter: (file) => !/\.(py|json)$/.test(file),
});
for (const file of ['favicon.svg', 'social-preview.png']) cpSync(join(root, 'assets', file), join(out, file));
console.log('Built site-dist.');

/** Two strangers got stuck further down the page. This is what everybody else sees there. */
async function visitLikeYou(browser) {
  const demo = await startDemo('broken');
  const context = await browser.newContext({ viewport: window });
  try {
    await context.route(
      (url) => url.hostname !== '127.0.0.1',
      async (route) => {
        const answer = demoInternet(new URL(route.request().url()));
        await (answer ? route.fulfill(answer) : route.abort());
      },
    );
    const page = await context.newPage();
    await page.goto(demo.url, { waitUntil: 'load' });
    await page.getByRole('button', { name: 'Accept all' }).click();
    // Scrolls until the place is exactly where the stranger's picture has it, so that both fit together.
    const goTo = async (id, rule) => {
      const visit = report.pages[0].visits.find((one) => one.id === id);
      const { targets, exhibits } = visit.findings.find((finding) => finding.rule === rule);
      const place = page.locator(`css=${targets[0].selector}`).first();
      const top = exhibits[0].shot.marks[0].y * window.height;
      await place.evaluate((el, y) => {
        for (const _ of [1, 2]) scrollBy({ top: el.getBoundingClientRect().top - y, behavior: 'instant' });
      }, top);
      return place;
    };
    // Without the animation the missing text is where it was for the stranger. Then it may move in.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await goTo('calm-one', 'hidden-without-motion');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(out, 'pictures/reviews.jpg'), type: 'jpeg', quality: 72 });
    const field = await goTo('real-name', 'name-refused');
    await field.fill('Mary Miller');
    await field.blur();
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(out, 'pictures/form.jpg'), type: 'jpeg', quality: 72 });
  } finally {
    await context.close();
    await demo.close();
  }
}

async function photographReport(browser, colorScheme) {
  const viewport = { width: 1280, height: 760 };
  const context = await browser.newContext({ viewport, colorScheme, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(pathToFileURL(join(out, 'example/index.html')).href);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.screenshot({ path: join(out, `pictures/report-${colorScheme}.jpg`), type: 'jpeg', quality: 80 });
  await context.close();
}
