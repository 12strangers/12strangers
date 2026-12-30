import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { type BrowserChoice, BrowserError, candidates, nameOfBrowser, openBrowser } from '../../src/core/browser.ts';

/** What people read when it does not start. Node itself is a program that ends at once and is no browser. */
async function complaint(choice: BrowserChoice): Promise<string> {
  try {
    await (await openBrowser(choice)).close();
  } catch (error) {
    assert.ok(error instanceof BrowserError, String(error));
    return error.message;
  }
  return assert.fail('The browser started.');
}

describe('the browsers that are worth a try', () => {
  const everything = (): boolean => true;

  it('are the ones Playwright knows, and on Linux the Chromium of the system as well', () => {
    const known = [{ channel: 'chrome' }, { channel: 'msedge' }, { channel: 'chromium' }];
    assert.deepEqual(candidates(undefined, 'win32', everything), known);
    assert.deepEqual(candidates(undefined, 'darwin', everything), known);
    assert.deepEqual(
      candidates(undefined, 'linux', (path) => path === '/usr/bin/chromium'),
      [...known, { executablePath: '/usr/bin/chromium' }],
    );
    assert.deepEqual(
      candidates(undefined, 'linux', () => false),
      known,
    );
  });

  it('are fewer when somebody has asked for one', () => {
    assert.deepEqual(candidates('msedge', 'linux', everything), [{ channel: 'msedge' }]);
    assert.equal(candidates('chromium', 'linux', everything).length, 4);
    assert.deepEqual(candidates('/opt/brave', 'linux', everything), [{ executablePath: '/opt/brave' }]);
  });

  it('are called what people call them', () => {
    for (const [path, name] of [
      ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'Google Chrome'],
      ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'Google Chrome'],
      ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'Microsoft Edge'],
      ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', 'Microsoft Edge'],
      ['/opt/microsoft/msedge/msedge', 'Microsoft Edge'],
      ['/usr/lib/chromium/chromium', 'Chromium'],
      ['~/.cache/ms-playwright/chromium-1228/chrome-linux/chrome', 'Chromium'],
      ['/opt/thorium', 'Chromium'],
    ] as const)
      assert.equal(nameOfBrowser(path), name, path);
  });
});

describe('openBrowser', () => {
  it('says which browser could not be started', async () => {
    assert.match(
      await complaint({ browser: '/there/is/no/browser' }),
      /^Could not start the browser at \/there\/is\/no\/browser\./,
    );
  });

  it('is short and has no codes for colors in it', async () => {
    for (const browser of ['/there/is/no/browser', process.execPath, fileURLToPath(import.meta.url)]) {
      const text = await complaint({ browser });
      assert.ok(text.length < 600, text);
      assert.ok(!text.includes('\u001b'), JSON.stringify(text));
      assert.ok(!text.includes('<launching>'), text);
    }
  });

  it('does not recommend an option that was already given', async () => {
    assert.ok(!(await complaint({ browser: process.execPath, noSandbox: true })).includes('add --no-sandbox'));
  });
});
