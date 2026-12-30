import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BrowserError } from '../../src/core/browser.ts';
import { isLocal } from '../../src/core/local.ts';
import { parseAddress, UsageError } from '../../src/core/options.ts';
import { run } from '../../src/core/run.ts';
import type { RunOptions } from '../../src/core/types.ts';
import { STRANGERS } from '../../src/strangers/index.ts';
import { SOMEBODY } from '../helpers/fakes.ts';

describe('parseAddress', () => {
  const opens = (input: string): string => parseAddress(input).href;

  it('takes an address as it is', () => {
    assert.equal(opens('https://bakery.example/shop?a=1#top'), 'https://bakery.example/shop?a=1#top');
    assert.equal(opens('HTTP://BAKERY.EXAMPLE'), 'http://bakery.example/');
    assert.equal(opens(' https://bakery.example/ '), 'https://bakery.example/');
  });

  it('adds https when it was left out', () => {
    for (const host of ['bakery.example', 'bakery.example/shop', 'bakery.example:8443', 'my-shop.example:8443/a?b=c:1'])
      assert.equal(opens(host), new URL(`https://${host}`).href);
  });

  it('adds http for this computer, where there is usually no certificate', () => {
    for (const host of [
      'localhost',
      'localhost:3000/shop',
      'LOCALHOST:3000',
      'shop.localhost:3000',
      '127.0.0.1:8080',
      '[::1]:3000',
    ])
      assert.equal(opens(host), new URL(`http://${host}`).href, host);
  });

  it('does not take a name that only sounds local for this computer', () => {
    for (const host of ['localhost-tools.example', 'localhostel.example', '127.0.0.1.bakery.example'])
      assert.equal(opens(host), `https://${host}/`, host);
  });

  it('refuses everything that is not a web page', () => {
    for (const input of [
      'file:///etc/passwd',
      'javascript:alert(1)',
      'data:text/html,hello',
      'chrome://version',
      'view-source:https://bakery.example',
      'mailto:anna@example.com',
      'about:blank',
    ])
      assert.throws(() => parseAddress(input), UsageError, input);
  });

  it('refuses what is not an address at all', () => {
    for (const input of ['', ' ', 'https://', 'http://a b', 'two words', 'https://exa mple.com', 'http://[::1'])
      assert.throws(() => parseAddress(input), { name: 'UsageError', message: /is not a web address/ }, input);
  });

  it('does not repeat a password or a token when there is a mistake in the address', () => {
    for (const [input, said] of [
      ['http://anna:hunter2 x@bakery.example:99999/?token=s3cr3t', 'http://…@bakery.example:99999/?…'],
      ['http://anna:hun?ter2/@bakery.example:99999/', 'http://…@bakery.example:99999/'],
      ['1anna:hunter2@bakery.example:99999', '…@bakery.example:99999'],
      ['http://bakery example/reset/a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6#s3cr3t', 'http://bakery example/reset/…#…'],
      ['http://loca lhost:3000/shop', 'http://loca lhost:3000/shop'],
    ] as const)
      assert.throws(() => parseAddress(input), new UsageError(`"${said}" is not a web address.`), input);
  });

  it('refuses a password in an address and does not repeat it', () => {
    for (const input of ['https://anna:hunter2@bakery.example', 'https://anna@bakery.example'])
      assert.throws(
        () => parseAddress(input),
        (error: Error) => {
          assert.ok(error instanceof UsageError);
          assert.match(error.message, /--storage-state or --header/);
          assert.ok(!error.message.includes('hunter2'));
          return true;
        },
      );
  });
});

describe('isLocal', () => {
  it('knows this computer', () => {
    for (const host of ['localhost', 'shop.localhost', '127.0.0.1', '127.1.2.3', '[::1]', 'LOCALHOST'])
      assert.equal(isLocal(host), true, host);
    for (const host of ['localhost.example', 'mylocalhost', '127.0.0.1.example', '128.0.0.1', '10.0.0.1', ''])
      assert.equal(isLocal(host), false, host);
  });
});

describe('run', () => {
  /** There is no such browser, so nothing can start by accident. */
  const go = (options: Partial<RunOptions>) =>
    run({ urls: ['http://127.0.0.1:9/'], browser: '/there/is/no/browser', ...options });
  const refuses = (options: Partial<RunOptions>, message: RegExp) =>
    assert.rejects(go(options), (error: Error) => {
      assert.ok(error instanceof UsageError, `${error.name}: ${error.message}`);
      assert.match(error.message, message);
      return true;
    });

  it('gets as far as the browser when all is well', async () => {
    await assert.rejects(go({}), BrowserError);
    const plusOnes = [SOMEBODY];
    await assert.rejects(
      go({ plusOnes, only: ['somebody', 'tabber'], skip: ['tabber'], ignore: ['page-error'] }),
      BrowserError,
    );
  });

  it('refuses an address before anything else happens', async () => {
    await refuses({ urls: ['https://bakery.example', 'ftp://bakery.example'] }, /Only http and https/);
  });

  it('refuses what cannot be an option, and says what can', async () => {
    const wrong = (options: Record<string, unknown>) => options as Partial<RunOptions>;
    for (const [options, message] of [
      [wrong({ urls: [] }), /There is no address to visit\. "urls" needs at least one\./],
      [wrong({ urls: 'https://bakery.example' }), /"urls" needs at least one/],
      [wrong({ maxSteps: 0.5 }), /"maxSteps" has to be a whole number from 0 to 50, not 0\.5\./],
      [wrong({ maxSteps: '8' }), /"maxSteps" has to be a whole number from 0 to 50, not "8"\./],
      [wrong({ parallel: 0 }), /"parallel" has to be a whole number from 1/],
      [wrong({ timeoutMs: 90 }), /"timeoutMs" has to be a whole number from 1000 to \d+, not 90\./],
      [wrong({ timeoutMs: Number.NaN }), /"timeoutMs" has to be a whole number .* not NaN\./],
      [wrong({ consent: 'yes' }), /"consent" can be accept, decline, ignore, not "yes"\./],
      [wrong({ headers: { 'X Preview': '1' } }), /"X Preview" is not a header name\./],
      [wrong({ headers: { 'X-Preview': 1 } }), /The value of the header "X-Preview" has to be a text\./],
      [wrong({ headers: { 'X-Preview': 'a\r\nHost: evil' } }), /has a line break in it\./],
    ] as const)
      await refuses(options, message);
  });

  it('refuses names it does not know', async () => {
    await refuses({ only: ['tabbr'] }, /no stranger called "tabbr"\. Did you mean "tabber"\?/);
    await refuses({ only: ['the baker'] }, /no stranger called "the baker"\. Run "12strangers list"/);
    await refuses({ skip: ['Tabber'] }, /no stranger called "Tabber"/);
  });

  it('refuses a rule it does not know, before it starts a browser', async () => {
    await refuses({ ignore: ['page-eror'] }, /no rule called "page-eror"\. Did you mean "page-error"\?/);
    await refuses({ ignore: ['stale-bread'] }, /no rule called "stale-bread"\. Run "12strangers explain"/);
  });

  it('knows the rules of strangers that were brought along', async () => {
    const rules = [{ id: 'too-loud', severity: 'note' as const, title: 'Too loud', means: 'Loud.', fix: 'Hush.' }];
    await refuses({ ignore: ['too-loud'] }, /no rule called "too-loud"/);
    await assert.rejects(go({ plusOnes: [{ ...SOMEBODY, rules }], ignore: ['too-loud'] }), BrowserError);
  });

  it('refuses two strangers with the same id', async () => {
    await refuses({ plusOnes: [{ ...SOMEBODY, id: 'tabber' }] }, /same id/);
    await refuses({ plusOnes: [SOMEBODY, SOMEBODY] }, /same id/);
  });

  it('does not start when nobody is left', async () => {
    await refuses({ skip: STRANGERS.map((who) => who.id) }, /Nobody is left/);
    await refuses({ only: ['tabber'], skip: ['tabber'] }, /Nobody is left/);
    await refuses({ only: [] }, /Nobody is left/);
  });
});
