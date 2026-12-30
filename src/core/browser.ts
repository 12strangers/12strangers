/** Finds and starts the browser that is already on this machine. */

import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { stripVTControlCharacters } from 'node:util';
import { type Browser, chromium } from 'playwright-core';

export class BrowserError extends Error {
  override name = 'BrowserError';
}

export interface BrowserChoice {
  browser?: string;
  headed?: boolean;
  noSandbox?: boolean;
  /** With an outside world that is made up, the browser itself stays at home as well. */
  fakeInternet?: unknown;
}

const CHANNELS = ['chrome', 'msedge', 'chromium'];

/** Where Linux distributions put their Chromium. Playwright only looks for Chrome, Edge and its own download. */
const ON_LINUX = ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium'];

/** Playwright already turns off most of what gets in the way. A second --disable-features would replace its list. */
export const ARGS = [
  // Nobody can see or stop what a shared worker sends, so pages do without, as they do on many phones.
  '--disable-shared-workers',
  // The browser asks Google or Microsoft about every form it sees, to fill it in. That is nobody's business
  // here. Browsers refuse to connect to port 9, so the question goes nowhere.
  '--autofill-server-url=https://127.0.0.1:9/',
];

const HELP = `No Chrome, Edge or Chromium was found on this machine.
Install Google Chrome, or run: npx playwright-core install chromium
If your browser lives somewhere unusual, pass its full path with --browser.`;

/** Every browser that is worth a try, the best one first. */
export function candidates(
  wanted?: string,
  system: string = process.platform,
  exists: (path: string) => boolean = existsSync,
): { channel?: string; executablePath?: string }[] {
  if (wanted && !CHANNELS.includes(wanted)) return [{ executablePath: wanted }];
  const channels = wanted ? [wanted] : CHANNELS;
  const paths = system === 'linux' && channels.includes('chromium') ? ON_LINUX.filter((path) => exists(path)) : [];
  return [...channels.map((channel) => ({ channel })), ...paths.map((executablePath) => ({ executablePath }))];
}

/** Finds nobody but this computer, so the browser cannot call its maker either. */
const AT_HOME = '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost, EXCLUDE *.localhost';

export async function openBrowser(choice: BrowserChoice = {}): Promise<Browser> {
  const common = {
    headless: !choice.headed,
    chromiumSandbox: !choice.noSandbox,
    args: choice.fakeInternet ? [...ARGS, AT_HOME] : ARGS,
  };
  let problem: string | undefined;
  for (const candidate of candidates(choice.browser)) {
    const path = candidate.executablePath;
    try {
      return await chromium.launch({ ...common, ...candidate });
    } catch (error) {
      // "Not installed" is expected while looking around. Anything else is worth reporting.
      if (path || !/is not found|doesn't exist|does not exist/i.test(String(error)))
        problem ??= explain(
          error,
          path ? `Could not start the browser at ${path}.` : 'The browser did not start.',
          choice,
        );
    }
  }
  throw new BrowserError(problem ?? HELP);
}

/** What people call this browser, and where it was found. */
export async function describeBrowser(browser: Browser): Promise<{ name: string; path: string }> {
  const cdp = await browser.newBrowserCDPSession();
  const { commandLine } = await cdp.send('SystemInfo.getInfo');
  const [, quoted, plain = ''] = /^"([^"]+)"|^(.+?)(?= -|$)/.exec(commandLine) ?? [];
  return { name: nameOfBrowser(quoted ?? plain), path: (quoted ?? plain).replace(homedir(), '~') };
}

export function nameOfBrowser(path: string): string {
  if (/msedge|microsoft.edge/i.test(path)) return 'Microsoft Edge';
  return /chrome/i.test(path) && !/chromium/i.test(path) ? 'Google Chrome' : 'Chromium';
}

function explain(error: unknown, lead: string, { noSandbox }: BrowserChoice): string {
  const text = stripVTControlCharacters(String(error));
  if (/sandbox/i.test(text) && !noSandbox)
    return `${lead}
The browser could not set up its sandbox, which is common in containers.
If you trust the pages you are testing, add --no-sandbox.`;
  // Playwright adds the whole command line, which can be longer than the screen.
  const lines = text.split('\n').filter((line) => line.trim() && !/<launching>|^(Call log|Browser logs):/.test(line));
  return `${lead}\n${lines.slice(0, 3).join('\n')}`;
}
