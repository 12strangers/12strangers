/** Checks the machine, so that a bug report starts with facts. */

import type { Browser } from 'playwright-core';
import { describeBrowser, openBrowser } from '../core/browser.ts';
import { VERSION } from '../version.ts';
import { green, type Io, red, yellow } from './io.ts';
import type { Parsed } from './options.ts';

/** How a line starts, with a second version for consoles that cannot show the sign. */
const MARK = {
  good: [green, '✓', 'ok'],
  careful: [yellow, '~', '~ '],
  bad: [red, '✗', 'no'],
} as const;

export async function doctorCommand(parsed: Parsed, io: Io): Promise<number> {
  const line = (state: keyof typeof MARK, label: string, value: string): void => {
    const [paint, sign, plain] = MARK[state];
    io.out(`  ${paint(io, io.unicode ? sign : plain)} ${label.padEnd(12)}${value}\n`);
  };
  io.out('\n');
  line('good', '12strangers', VERSION);
  line('good', 'Node.js', process.versions.node);
  line('good', 'System', `${process.platform} ${process.arch}`);
  const wanted = parsed.text.get('browser');
  const noSandbox = parsed.flags.has('no-sandbox');
  let healthy = false;
  let browser: Browser | undefined;
  try {
    browser = await openBrowser({ ...(wanted ? { browser: wanted } : {}), noSandbox });
    const { name, path } = await describeBrowser(browser);
    const page = await browser.newPage();
    await page.setContent('<p>Hello</p>');
    const text = await page.locator('p').textContent();
    const picture = await page.screenshot();
    healthy = text === 'Hello' && picture.length > 0;
    line(healthy ? 'good' : 'bad', 'Browser', `${name} ${browser.version()}`);
    line('good', 'Found at', path);
    if (noSandbox) line('careful', 'Sandbox', 'off, because you asked for it. Only visit pages you trust');
    else line('good', 'Sandbox', 'on');
  } catch (error) {
    healthy = false;
    line(
      'bad',
      'Browser',
      error instanceof Error ? error.message.replaceAll('\n', `\n${' '.repeat(16)}`) : String(error),
    );
  } finally {
    await browser?.close();
  }
  io.out(healthy ? '\n  Everything is ready.\n\n' : '\n  Fix the line above and try again.\n\n');
  return healthy ? 0 : 3;
}
