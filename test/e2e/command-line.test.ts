/**
 * The program as people use it: a process of its own that gets words and gives back text,
 * files and an exit code. What the strangers find on a page has its own tests.
 */

import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { PageReport } from '../../src/core/types.ts';
import { cli, filesBelow, inFolder, start } from '../helpers/cli.ts';
import { browsersOf, survivors } from '../helpers/processes.ts';
import { problemsWith, type Schema } from '../helpers/schema.ts';
import { shop } from '../helpers/send.ts';
import { type Route, type Site, startSite } from '../helpers/site.ts';

const LOG = '<p id="log">Nobody has asked for anything</p>';
const HOURS = `<button type="button" onclick="log.textContent = 'We open at seven'">Opening hours</button>`;
/** Works with a mouse and with nothing else. */
const menuFor = (name: string): string =>
  `<div class="menu" style="cursor: pointer" onclick="log.textContent = 'Here is our ${name}'">${name}</div>`;
const GOOD = shop(LOG + HOURS);
const BAD = shop(LOG + HOURS + menuFor('Menu'));

const schema: Schema = JSON.parse(readFileSync(new URL('../../docs/report.schema.json', import.meta.url), 'utf8'));

/** A site and an empty folder to work in. Both are gone afterwards. */
const at = (routes: Record<string, Route>, work: (site: Site, folder: string) => Promise<void>): Promise<void> =>
  inFolder('command-line', async (folder) => {
    const site = await startSite(routes);
    try {
      await work(site, folder);
    } finally {
      await site.close();
    }
  });

describe('12strangers <address>', { concurrency: 3 }, () => {
  it('writes a report, says what is wrong, and says how to check the repair', () => {
    let isRepaired = false;
    return at({ '/': () => (isRepaired ? GOOD : BAD) }, async ({ url }, folder) => {
      const first = await cli(folder, [url, '--only', 'tabber,blocker', '--max-steps', '5', '--format', 'agent,junit']);
      assert.equal(first.code, 0, first.all);
      assert.match(first.out, /1 of 2 strangers got in/, first.all);
      assert.match(first.out, /"Menu"/, first.all);
      assert.match(first.err, /^Visiting http.*\n {4}You +\d+ words, 2 controls that work\n/, first.all);

      const files = filesBelow(join(folder, '12strangers-report'));
      for (const name of ['.gitignore', 'index.html', 'report.json', 'agent.md', 'junit.xml'])
        assert.ok(files.has(name), `There is no ${name}.\n${first.all}`);
      assert.deepEqual(problemsWith(JSON.parse(String(files.get('report.json'))), schema), []);

      isRepaired = true;
      const [, command = ''] = /npx 12strangers (http.*)/.exec(String(files.get('agent.md'))) ?? [];
      const second = await cli(folder, command.trim().split(' '));
      assert.equal(second.code, 0, `${command}\n${second.all}`);
      assert.match(second.out, /got in/, second.all);
      // The first report is still there, to compare the two.
      assert.ok(filesBelow(join(folder, '12strangers-again')).has('index.html'), second.all);
      assert.deepEqual(filesBelow(join(folder, '12strangers-report')).get('report.json'), files.get('report.json'));
    });
  });

  it('prints what a program asks for, and nothing else', () =>
    at({ '/': BAD }, async ({ url }, folder) => {
      const [json, agent, quiet] = await Promise.all(
        ['--json', '--agent', '--quiet'].map((option) =>
          cli(folder, [url, '--only', 'tabber', option, '--out', `report${option}`]),
        ),
      );
      assert.ok(json && agent && quiet);
      assert.deepEqual(problemsWith(JSON.parse(json.out), schema), [], json.all);
      assert.match(agent.out, /click-only-control|unreachable-control/, agent.all);
      assert.ok(!agent.out.includes('\u001b'), agent.all);
      assert.deepEqual([quiet.code, quiet.out, quiet.err], [0, '', ''], quiet.all);
    }));

  it('fails the build as strictly as somebody wants, and forgives what is known', () => {
    let content = BAD;
    return at({ '/': () => content }, async ({ url }, folder) => {
      const visit = (...more: string[]) => cli(folder, [url, '--only', 'tabber', ...more]);
      const strict = ['--fail-on', 'struggled', '--baseline', 'known.json'];

      const nothingYet = await visit(...strict);
      assert.equal(nothingYet.code, 2, nothingYet.all);
      assert.match(nothingYet.err, /There is no baseline at .*known\.json\. Create it with --update-baseline\./);

      const written = await visit(...strict, '--update-baseline');
      assert.equal(written.code, 0, written.all);
      assert.match(written.err, /Wrote 1 entry to known\.json, one for each element with a problem\./);

      const known = await visit(...strict);
      assert.equal(known.code, 0, known.all);

      content = shop(LOG + HOURS + menuFor('Menu') + menuFor('Prices'));
      const worse = await visit(...strict);
      assert.equal(worse.code, 1, worse.all);
      assert.match(worse.out, /"Prices"/, worse.all);
    });
  });

  it('visits a folder, and calls it by its name', () =>
    inFolder('command-line-folder', async (folder) => {
      mkdirSync(join(folder, 'my site'));
      writeFileSync(
        join(folder, 'my site/index.html'),
        GOOD.replace('</head>', '<link rel="stylesheet" href="look & feel.css"></head>'),
      );
      writeFileSync(join(folder, 'my site/look & feel.css'), 'body { background: rgb(1, 2, 3); color: white }');
      const { code, out, all } = await cli(folder, ['my site', '--only', 'tabber', '--json']);
      assert.equal(code, 0, all);
      const [page] = JSON.parse(out).pages;
      assert.equal(page.target, './my site', all);
      assert.equal(page.visits[0].verdict, 'got-in', all);
      assert.match(String(filesBelow(join(folder, '12strangers-report')).get('index.html')), /\.\/my site/);
    }));

  it('goes where the config file says, and takes the strangers of the project along', () =>
    at({ '/': GOOD }, async ({ url }, folder) => {
      writeFileSync(
        join(folder, '12strangers.config.js'),
        `export default {
  urls: ['${url}'],
  only: ['regular'],
  strangers: [{
    id: 'regular',
    name: 'The Regular',
    line: 'Comes every day and wants the opening hours.',
    why: 'Half of the customers are regulars.',
    welcome: 'Found the opening hours.',
    rules: [{ id: 'no-prices', severity: 'blocker', title: 'No prices', means: 'They have to ask.', fix: 'Add them.' }],
    async check(visit) {
      const text = await visit.page.innerText('body');
      return /€/.test(text) ? [] : [{ rule: 'no-prices', title: 'They looked for a price and found none.' }];
    },
  }],
};
`,
      );
      const { code, out, all } = await cli(folder, []);
      assert.equal(code, 1, all);
      assert.match(out, /The Regular[\s\S]*They looked for a price and found none\./, all);
    }));

  it('has a code of its own for a page that nobody could test, and for a mistake', () =>
    at({ '/': { status: 404, body: 'Nothing here' } }, async ({ url }, folder) => {
      const [missing, mistake] = await Promise.all([
        cli(folder, [url, '--only', 'tabber']),
        cli(folder, [url, '--only', 'tabbber', '--out', 'elsewhere']),
      ]);
      assert.equal(missing?.code, 3, missing?.all);
      assert.match(missing?.out ?? '', /no page at this address \(HTTP 404\)/, missing?.all);
      assert.deepEqual(
        [mistake?.code, mistake?.out, mistake?.err],
        [2, '', 'Oops. There is no stranger called "tabbber". Did you mean "tabber"?\n'],
      );
      assert.ok(![...filesBelow(folder).keys()].some((file) => file.startsWith('elsewhere')));
    }));

  it('visits the page that is there when another one is not', () =>
    at({ '/': GOOD }, async ({ url }, folder) => {
      const { code, all } = await cli(folder, [url, 'http://127.0.0.1:1/', '--only', 'tabber', '--wait', '2']);
      assert.equal(code, 3, all);
      const { pages } = JSON.parse(String(filesBelow(folder).get('12strangers-report/report.json')));
      assert.deepEqual(
        pages.map((page: PageReport) => [page.normal.ok, page.visits.length]),
        [
          [true, 1],
          [false, 0],
        ],
      );
    }));

  it('keeps the last report when the browser does not start', () =>
    at({ '/': GOOD }, async ({ url }, folder) => {
      const first = await cli(folder, [url, '--only', 'tabber', '--format', 'markdown']);
      assert.equal(first.code, 0, first.all);
      const before = filesBelow(folder);
      const second = await cli(folder, [url, '--only', 'tabber', '--browser', join(folder, 'no-browser')]);
      assert.notEqual(second.code, 0, second.all);
      assert.deepEqual([...filesBelow(folder).keys()], [...before.keys()]);
    }));

  it('explains what keeps everybody out, and what helps', () =>
    at(
      {
        '/': GOOD,
        '/orders': { status: 302, headers: { location: '/login?next=/orders' }, body: '' },
        '/login': shop('<form><label>Email <input type="email"></label> <button type="button">Log in</button></form>'),
      },
      async ({ url }, folder) => {
        const [orders, never, riddle] = await Promise.all([
          cli(folder, [`${url}orders`, '--only', 'tabber', '--out', 'a']),
          cli(folder, [url, '--only', 'tabber', '--out', 'b', '--wait-for', '#menu', '--timeout', '25']),
          cli(folder, [url, '--only', 'tabber', '--out', 'c', '--wait-for', 'main >>> [']),
        ]);
        assert.ok(orders && never && riddle);
        const text = ({ out }: { out: string }): string => out.replace(/\s+/g, ' ');
        assert.equal(orders.code, 3, orders.all);
        assert.match(
          text(orders),
          /The page sends everybody to its login, http.*\/login\?next=…\. Use --storage-state/,
        );
        assert.equal(never.code, 3, never.all);
        assert.match(text(never), /Nothing visible matched "#menu" within \d+ seconds\./, never.all);
        assert.equal(riddle.code, 3, riddle.all);
        assert.match(text(riddle), /Browsers do not understand the selector "main >>> \["\./, riddle.all);
      },
    ));

  it('leaves no browser behind when somebody stops it halfway', () =>
    at({ '/': GOOD }, async ({ url }, folder) => {
      const { child, done } = start(folder, [url]);
      let browsers = await browsersOf(child.pid ?? 0);
      for (const until = Date.now() + 30_000; browsers.length === 0 && Date.now() < until; )
        browsers = await browsersOf(child.pid ?? 0);
      assert.ok(browsers.length > 0, 'There was no browser, so this proves nothing.');
      child.kill();
      const { code, all } = await done;
      assert.notEqual(code, 0, all);
      assert.deepEqual(await survivors(browsers), []);
    }));
});

describe('the other commands', { concurrency: 3 }, () => {
  it('doctor names the browser and says where it is', () =>
    inFolder('doctor', async (folder) => {
      const [{ code, out, all }, open] = await Promise.all([
        cli(folder, ['doctor']),
        cli(folder, ['doctor', '--no-sandbox']),
      ]);
      assert.equal(code, 0, all);
      // "ok" is for the terminals of Windows that cannot show the sign.
      assert.match(out, /(ok|✓) Browser +(Google Chrome|Microsoft Edge|Chromium) \d+\.[\d.]+\n/, all);
      assert.match(out, /(ok|✓) Found at +\S.+\n/, all);
      assert.match(out, /(ok|✓) Sandbox +on\n/, all);
      assert.match(out, /Everything is ready\./, all);
      assert.equal(open.code, 0, open.all);
      assert.match(open.out, /~ +Sandbox +off, because you asked for it/, open.all);
      assert.deepEqual([...filesBelow(folder).keys()], []);
    }));

  it('demo fails when something is in the way of a file that was asked for', () =>
    inFolder('demo-full', async (folder) => {
      mkdirSync(join(folder, 'report/junit.xml'), { recursive: true });
      const { code, all } = await cli(folder, ['demo', '--only', 'real-name', '--format', 'junit', '--out', 'report']);
      assert.equal(code, 2, all);
    }));

  it('demo shows both bakeries', () =>
    inFolder('demo', async (folder) => {
      const only = ['--only', 'tabber,real-name'];
      const [before, after] = await Promise.all([
        cli(folder, ['demo', ...only]),
        cli(folder, ['demo', '--fixed', ...only, '--out', 'fixed']),
      ]);
      assert.equal(before?.code, 0, before?.all);
      assert.match(before?.out ?? '', /None of 2 strangers got in/, before?.all);
      assert.equal(after?.code, 0, after?.all);
      assert.match(after?.out ?? '', /(All|Both) .*strangers got in/, after?.all);
    }));
});
