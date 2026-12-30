/** The browser itself should not tell its maker about the pages that somebody tests. */

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { ARGS, type BrowserChoice, openBrowser } from '../../src/core/browser.ts';
import { type Site, startSite } from '../helpers/site.ts';

const FORM = `<!doctype html><title>Form</title><form><input type="email" name="mail"><input type="password"></form>`;
const NOWHERE = /^https:\/\/127\.0\.0\.1:9\//;

/** What the browser wrote down about its own network, also what it never showed to the page. */
async function logOf(address: string, choice: BrowserChoice = {}): Promise<string> {
  const folder = mkdtempSync(join(tmpdir(), '12strangers-'));
  const log = join(folder, 'net.json');
  ARGS.push(`--log-net-log=${log}`);
  try {
    const browser = await openBrowser(choice);
    const page = await browser.newPage();
    await page.goto(address);
    await page.waitForTimeout(3000);
    await browser.close();
    return readFileSync(log, 'utf8');
  } finally {
    ARGS.pop();
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
  }
}

describe('the browser', () => {
  let site: Site;
  before(async () => {
    site = await startSite({ '/': FORM });
  });
  after(() => site.close());

  it('asks nobody about the forms on a page', async () => {
    const log = await logOf(site.url);
    const tried = [...log.matchAll(/"url":"(https?:[^"]+)"/g)].map(([, address = '']) => address);
    assert.ok(tried.includes(site.url), 'The list does not even have the page.');
    const asked = tried.filter((address) => /autofill|\/v1\/pages\//i.test(address) && !NOWHERE.test(address));
    assert.deepEqual([...new Set(asked)], []);
  });

  it('calls nobody at all when the outside world is made up', async () => {
    const log = await logOf(site.url.replace('127.0.0.1', 'localhost'), { fakeInternet: () => undefined });
    const called = [...log.matchAll(/"address":"([^"]+)"/g)].map(([, address = '']) => address);
    assert.ok(called.length > 0, 'The list does not even have the page.');
    assert.deepEqual(
      // Chrome picks the last one to find out if there is IPv6, and sends nothing there.
      [...new Set(called)].filter((a) => !/^(127\.0\.0\.1|\[::1\]|\[2001:4860:4860::8888\]):/.test(a)),
      [],
    );
  });
});
