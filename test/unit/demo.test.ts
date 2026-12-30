import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext, Script } from 'node:vm';
import { gzipSync } from 'node:zlib';
import type { StaticServer } from '../../src/core/serve.ts';
import { demoInternet, startDemo } from '../../src/demo/index.ts';
import { STRANGERS } from '../../src/strangers/index.ts';

type Version = 'broken' | 'fixed';

const DEMO = fileURLToPath(new URL('../../demo/', import.meta.url));
const VERSIONS: Version[] = ['broken', 'fixed'];
const SOURCES = ['index.html', 'style.css', 'app.js'];

const read = (file: string): string => readFileSync(join(DEMO, file), 'utf8');
const sources = (version: Version): string => SOURCES.map((file) => read(`${version}/${file}`)).join('\n');
const all = (text: string, pattern: RegExp): string[] => [...text.matchAll(pattern)].map((match) => match[1] ?? '');

/** Every file of its own that a version mentions, in the page, the style sheet and the script. */
function mentionedFiles(version: Version): string[] {
  const text = sources(version);
  return [
    ...new Set([
      ...all(text, /(?:src|href)="([^"#:]+)"/g),
      ...all(text, /url\(([^)]+)\)/g),
      ...all(text, /src: '([^']+)'/g),
      ...all(text, /picture: '([^']+)'/g).map((name) => `pictures/${name}`),
    ]),
  ].sort();
}

const pictures = (version: Version): string[] => mentionedFiles(version).filter((file) => file.startsWith('pictures/'));

describe('the demo bakery', () => {
  const servers = new Map<Version, StaticServer>();

  before(async () => {
    for (const version of VERSIONS) servers.set(version, await startDemo(version));
  });

  after(async () => {
    for (const server of servers.values()) await server.close();
  });

  async function get(version: Version, file: string): Promise<{ response: Response; body: Buffer }> {
    const response = await fetch(new URL(file, servers.get(version)?.url));
    return { response, body: Buffer.from(await response.arrayBuffer()) };
  }

  for (const version of VERSIONS) {
    it(`serves every file that the ${version} version mentions`, async () => {
      for (const file of ['', 'robots.txt', ...mentionedFiles(version)]) {
        const { response, body } = await get(version, file);
        assert.equal(response.status, 200, `${file} is missing`);
        assert.ok(body.length > 0, `${file} is empty`);
      }
    });

    it(`has no file that the ${version} version does not use`, () => {
      const files = readdirSync(join(DEMO, version), { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) =>
          join(entry.parentPath, entry.name)
            .slice(join(DEMO, version).length + 1)
            .replaceAll('\\', '/'),
        );
      const used = new Set(['index.html', 'robots.txt', ...mentionedFiles(version)]);
      assert.deepEqual(
        files.filter((file) => !used.has(file)),
        [],
      );
    });

    it(`lets AI assistants read the ${version} version`, () => {
      const robots = read(`${version}/robots.txt`);
      assert.match(robots, /^User-agent: \*\nAllow: \/$/m);
      assert.doesNotMatch(robots, /Disallow/);
    });

    it(`answers for every outside address in the ${version} version`, () => {
      const addresses = all(sources(version), /(https:\/\/[^"'\s]+)/g);
      assert.ok(addresses.length >= 3);
      for (const address of addresses) assert.equal(demoInternet(new URL(address))?.status, 200, address);
    });

    it(`opens no early connection in the ${version} version`, () => {
      // Those cannot be answered by the stand-in internet. They would reach the real one.
      assert.doesNotMatch(sources(version), /preconnect|dns-prefetch/);
    });
  }

  it('shows the same pictures and says the same words in both versions', () => {
    assert.deepEqual(pictures('broken'), pictures('fixed'));

    const body = read('fixed/index.html').replace(/<!--[\s\S]*?-->|<head>[\s\S]*<\/head>/g, '');
    const texts = body.split(/<[^>]*>/).map((text) => text.trim());
    const words = [...new Set(texts)].filter((text) => /\p{L}/u.test(text));
    assert.ok(words.length > 80, `only ${words.length} texts found`);
    const script = read('broken/app.js');
    assert.deepEqual(
      words.filter((text) => !script.includes(text)),
      [],
    );
  });

  it('asks the same price everywhere', () => {
    const breads = read('fixed/index.html').split('<li class="bread">').slice(1);
    assert.equal(breads.length, 9);
    for (const bread of breads) {
      const [name = ''] = all(bread, /<h3[^>]*>([^<]+)/g);
      const [price = ''] = all(bread, /<p class="price">\$([\d.]+)/g);
      const cents = Math.round(Number(price) * 100);
      assert.ok(bread.includes(`data-name="${name}" data-cents="${cents}"`), `${name} costs something else`);
      assert.match(read('broken/app.js'), new RegExp(`name: '${name}',\\s+cents: ${cents},`));
    }
  });

  it('makes the script that blocks the broken version', async () => {
    const { response, body } = await get('broken', 'polyfills.js');
    assert.equal(body.length, 1_600_000);
    assert.equal(response.headers.get('content-length'), '1600000');
    assert.equal(response.headers.get('content-encoding'), null);
    assert.ok(gzipSync(body).length > 1_000_000, 'easy to pack, so it would not be slow behind a server that packs');
    const text = body.toString();
    assert.ok(text.startsWith(read('broken/polyfills.js')));
    assert.doesNotThrow(() => new Script(text));
  });

  it('makes the huge picture from the light one', async () => {
    const light = await get('fixed', 'pictures/hero.jpg');
    const huge = await get('broken', 'pictures/hero.jpg');
    assert.equal(huge.response.headers.get('content-type'), 'image/jpeg');
    assert.equal(huge.body.length, 6_000_000);
    assert.ok(light.body.length < 70_000);
    assert.deepEqual(huge.body.subarray(0, light.body.length), light.body);
    // The end marker of a JPEG. What follows it is never shown.
    assert.equal(light.body.subarray(-2).toString('hex'), 'ffd9');
  });

  it('needs nobody else in the fixed version until somebody says yes', () => {
    assert.doesNotMatch(read('fixed/index.html') + read('fixed/style.css'), /https?:\/\//);
  });

  it('marks a repair for every stranger, and names them in the right order', () => {
    const fixed = sources('fixed');
    STRANGERS.forEach(({ name }, index) => {
      assert.ok(fixed.includes(`Fix ${index + 1}: `), `no repair for ${name}`);
      assert.ok(fixed.includes(`${index + 1} ${name.replace('The ', '')}`), `${name} has another number`);
    });
    assert.doesNotMatch(sources('broken'), /Fix \d/);
  });

  it('stays small enough to be part of the package', () => {
    const files = readdirSync(DEMO, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
    const bytes = files.reduce((sum, file) => sum + statSync(join(file.parentPath, file.name)).size, 0);
    assert.ok(bytes < 200_000, `${bytes} bytes`);
  });
});

describe('the stand-in internet', () => {
  /** Runs a script of the stand-in internet and writes down what it does to the page. */
  function load(address: string, then = ''): { cookies: string[]; requests: string[] } {
    const cookies: string[] = [];
    const requests: string[] = [];
    const page = {
      document: {
        set cookie(text: string) {
          cookies.push(text.split('=')[0] ?? '');
        },
      },
      Image: class {
        set src(url: string) {
          requests.push(url);
        }
      },
      window: {},
    };
    runInNewContext(`${demoInternet(new URL(address))?.body}\n${then}`, page);
    return { cookies, requests };
  }

  it('stays out of the way of this machine', () => {
    for (const host of ['localhost', 'localhost:3000', 'shop.localhost', '127.0.0.1:8080', '[::1]:80'])
      assert.equal(demoInternet(new URL(`http://${host}/`)), undefined, host);
  });

  it('gives a 404 for everybody the bakery does not mention', () => {
    for (const host of [
      'example.com',
      'www.google.com',
      'localhost.example.com',
      '127.0.0.1.example.com',
      '192.168.0.1',
    ])
      assert.equal(demoInternet(new URL(`https://${host}/`))?.status, 404, host);
  });

  it('leaves the cookies and sends the requests that the real services are known for', () => {
    const google = load('https://www.googletagmanager.com/gtag/js?id=G-CRUMB00000');
    const hotjar = load('https://static.hotjar.com/c/hotjar-1.js?sv=6');
    const early = load('https://connect.facebook.net/en_US/fbevents.js', "window.fbq('track', 'PageView')");
    const facebook = load(
      'https://connect.facebook.net/en_US/fbevents.js',
      "window.fbq('init', '1'); window.fbq('track', 'PageView')",
    );
    assert.deepEqual(google.cookies, ['_ga']);
    assert.deepEqual(hotjar.cookies, ['_hjSessionUser_1']);
    assert.deepEqual(early, { cookies: [], requests: [] });
    assert.deepEqual(facebook.cookies, ['_fbp']);
    const requests = [...google.requests, ...facebook.requests];
    assert.deepEqual(
      requests.map((url) => new URL(url).hostname),
      ['www.google-analytics.com', 'www.facebook.com'],
    );
    for (const url of requests) assert.equal(demoInternet(new URL(url))?.contentType, 'image/gif');
  });
});
