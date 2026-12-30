import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { type StaticServer, serveFolder } from '../../src/core/serve.ts';

const scratch = fileURLToPath(new URL('../.tmp/', import.meta.url));
let dir: string;
let server: StaticServer;
let port: number;

interface Answer {
  status: number;
  headers: Map<string, string>;
  body: string;
}

/** Sends a request exactly as written. `fetch` would tidy up the paths we want to test. */
function ask(path: string, { method = 'GET', host = `127.0.0.1:${port}` } = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const socket = connect(port, '127.0.0.1', () => {
      socket.write(`${method} ${path} HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`);
    });
    socket.on('data', (chunk) => chunks.push(chunk));
    socket.on('error', reject);
    socket.on('close', () => {
      const text = Buffer.concat(chunks).toString('latin1');
      const end = text.indexOf('\r\n\r\n');
      const [first = '', ...lines] = text.slice(0, end).split('\r\n');
      const headers = new Map<string, string>();
      for (const line of lines) {
        const colon = line.indexOf(':');
        headers.set(line.slice(0, colon).toLowerCase(), line.slice(colon + 1).trim());
      }
      resolve({ status: Number(first.split(' ')[1]), headers, body: text.slice(end + 4) });
    });
  });
}

before(async () => {
  mkdirSync(scratch, { recursive: true });
  dir = mkdtempSync(join(scratch, 'serve-'));
  const site = join(dir, 'site');
  for (const folder of ['site/docs', 'site/empty', 'site/.git', 'site/two words', 'outside']) {
    mkdirSync(join(dir, folder), { recursive: true });
  }
  writeFileSync(join(site, 'index.html'), 'home');
  writeFileSync(join(site, 'about.html'), 'about');
  writeFileSync(join(site, 'docs/index.html'), 'docs');
  writeFileSync(join(site, 'two words/index.html'), 'two words');
  writeFileSync(join(site, 'style.css'), 'a{}');
  writeFileSync(join(site, 'app.js'), '1');
  writeFileSync(join(site, 'picture.SVG'), '<svg/>');
  writeFileSync(join(site, 'unknown.thing'), '?');
  writeFileSync(join(site, '50% rye.txt'), 'rye');
  writeFileSync(join(site, '.env'), 'SECRET');
  writeFileSync(join(site, '.git/config'), 'SECRET');
  writeFileSync(join(dir, 'secret.txt'), 'SECRET');
  writeFileSync(join(dir, 'outside/secret.txt'), 'SECRET');
  // Windows makes a junction, which needs no special rights. Elsewhere this is a plain link.
  symlinkSync(join(dir, 'outside'), join(site, 'way-out'), 'junction');
  symlinkSync(join(site, '.git'), join(site, 'to-hidden'), 'junction');
  symlinkSync(join(site, 'docs'), join(site, 'to-docs'), 'junction');

  server = await serveFolder(site, {
    virtual: {
      '/made/up.js': { contentType: 'text/javascript', body: () => Buffer.from('made up') },
      '/about.html': { contentType: 'text/html', body: () => Buffer.from('replaced') },
    },
  });
  port = Number(new URL(server.url).port);
});

after(async () => {
  await server.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('serveFolder: finding files', () => {
  it('gives an address on 127.0.0.1 that ends with a slash', () => {
    assert.match(server.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
  });

  it('serves files, folders with an index page and addresses without .html', async () => {
    for (const [path, body] of [
      ['/', 'home'],
      ['/index.html', 'home'],
      ['/?from=mail', 'home'],
      ['/docs/', 'docs'],
      ['/docs//index.html', 'docs'],
      ['/two%20words/', 'two words'],
    ] as const) {
      const answer = await ask(path);
      assert.equal(answer.status, 200, path);
      assert.equal(answer.body, body, path);
    }
    // about.html is replaced by a virtual file, but /about still reads the folder.
    assert.equal((await ask('/about')).body, 'about');
  });

  it('decodes an address once, so a percent sign in a name survives', async () => {
    assert.equal((await ask('/50%25%20rye.txt')).body, 'rye');
  });

  it('sends a folder without a slash to the address with one, so relative links work', async () => {
    const answer = await ask('/docs?page=2');
    assert.equal(answer.status, 302);
    assert.equal(answer.headers.get('location'), '/docs/?page=2');
    assert.equal((await ask('//two%20words')).headers.get('location'), '/two%20words/');
  });

  it('answers 404 for what is not there and never lists a folder', async () => {
    for (const path of ['/nope', '/nope/', '/empty', '/empty/', '/index.html/']) {
      const answer = await ask(path);
      assert.equal(answer.status, 404, path);
      assert.doesNotMatch(answer.body, /docs|style/, path);
    }
  });

  it('names the type of each file and forbids guessing', async () => {
    for (const [path, type] of [
      ['/', 'text/html; charset=utf-8'],
      ['/style.css', 'text/css; charset=utf-8'],
      ['/app.js', 'text/javascript; charset=utf-8'],
      ['/picture.SVG', 'image/svg+xml; charset=utf-8'],
      ['/unknown.thing', 'application/octet-stream'],
      ['/nope', 'text/plain; charset=utf-8'],
    ] as const) {
      const { headers } = await ask(path);
      assert.equal(headers.get('content-type'), type, path);
      assert.equal(headers.get('x-content-type-options'), 'nosniff', path);
    }
  });

  it('serves files made in memory, also in place of a file on disk', async () => {
    const made = await ask('/made/up.js?v=1');
    assert.equal(made.body, 'made up');
    assert.equal(made.headers.get('content-type'), 'text/javascript');
    assert.equal((await ask('/about.html')).body, 'replaced');
  });
});

describe('serveFolder: staying inside', () => {
  it('refuses every way out of the folder', async () => {
    for (const path of [
      '/../secret.txt',
      '/docs/../../secret.txt',
      '/..%2fsecret.txt',
      '/%2e%2e/secret.txt',
      '/%2E%2E%2Fsecret.txt',
      '/%252e%252e%252fsecret.txt',
      '/%252e%252e/secret.txt',
      '/..\\secret.txt',
      '/..%5csecret.txt',
      '/%c0%ae%c0%ae/secret.txt',
      '/....//secret.txt',
      '/secret.txt%00.html',
      '/index.html%00',
      '/%',
      `/${join(dir, 'secret.txt').replaceAll('\\', '/')}`,
      '/C:/Windows/win.ini',
      '/c%3A%5CWindows%5Cwin.ini',
      '//127.0.0.1/c$/Windows/win.ini',
      'http://example.com/',
      '*',
    ]) {
      const answer = await ask(path);
      assert.equal(answer.status, 404, path);
      assert.doesNotMatch(answer.body, /SECRET|home/, path);
    }
  });

  it('serves no dotfiles, whatever they are called on the way in', async () => {
    for (const path of ['/.env', '/%2eenv', '/.env::$DATA', '/.git/config', '/docs/.', '/ENV~1']) {
      assert.equal((await ask(path)).status, 404, path);
    }
    assert.equal((await ask('/index.html::$DATA')).status, 404);
  });

  it('follows links inside the folder, but not out of it or to hidden files', async () => {
    assert.equal((await ask('/to-docs/')).body, 'docs');
    assert.equal((await ask('/way-out/secret.txt')).status, 404);
    assert.equal((await ask('/to-hidden/config')).status, 404);
  });
});

describe('serveFolder: a single page', () => {
  it('hands out the page and what pages are made of, and nothing else', async () => {
    const one = await serveFolder(join(dir, 'site'), { page: 'about.html' });
    try {
      const answersFor = async (paths: string[]): Promise<number[]> =>
        Promise.all(paths.map(async (path) => (await fetch(new URL(path, one.url), { redirect: 'manual' })).status));
      const parts = ['about.html', 'about.html?from=mail', 'about', 'style.css', 'app.js', 'picture.SVG'];
      assert.deepEqual(new Set(await answersFor(parts)), new Set([200]));
      assert.deepEqual([...one.kept], []);
      // A folder gives itself away as little as a file does.
      const others = ['', 'index.html', 'docs', 'docs/', 'unknown.thing', '50%25%20rye.txt', 'missing.txt', '.env'];
      assert.deepEqual(new Set(await answersFor(others)), new Set([404]));
      assert.deepEqual([...one.kept].sort(), ['50% rye.txt', 'docs/index.html', 'index.html', 'unknown.thing']);
    } finally {
      await one.close();
    }
  });

  it('says the same about a file that is kept back and one that is not there', async () => {
    const one = await serveFolder(join(dir, 'site'), { page: 'about.html' });
    try {
      const [kept, missing] = await Promise.all(
        ['50%25%20rye.txt', 'no%20such.txt'].map(async (path) => {
          const { status, headers, statusText } = await fetch(new URL(path, one.url));
          return [status, statusText, headers.get('content-length'), headers.get('content-type')];
        }),
      );
      assert.deepEqual(kept, missing);
    } finally {
      await one.close();
    }
  });
});

describe('serveFolder: who may ask, and how', () => {
  it('cannot be reached from the network', async (t) => {
    const outside = Object.values(networkInterfaces())
      .flatMap((addresses) => addresses ?? [])
      .find(({ family, internal }) => family === 'IPv4' && !internal);
    if (!outside) return t.skip('this machine has no network');
    const reached = await new Promise<boolean>((resolve) => {
      const socket = connect({ port, host: outside.address, timeout: 3000 });
      for (const event of ['connect', 'timeout', 'error']) {
        socket.once(event, () => {
          socket.destroy();
          resolve(event === 'connect');
        });
      }
    });
    assert.equal(reached, false);
  });

  it('answers only to its own name and port', async () => {
    for (const host of [`127.0.0.1:${port}`, `localhost:${port}`, `LocalHost:${port}`]) {
      assert.equal((await ask('/', { host })).status, 200, host);
    }
    for (const host of [
      'rebound.example',
      `rebound.example:${port}`,
      '127.0.0.1',
      'localhost',
      `localhost:${port + 1}`,
      `127.0.0.1:${port}.rebound.example`,
      '',
    ]) {
      const answer = await ask('/', { host });
      assert.equal(answer.status, 403, host);
      assert.doesNotMatch(answer.body, /home/, host);
    }
  });

  it('hands out files and nothing else', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'TRACE']) {
      const answer = await ask('/', { method });
      assert.equal(answer.status, 405, method);
      assert.equal(answer.headers.get('allow'), 'GET, HEAD', method);
    }
  });

  it('answers HEAD with the size and no body', async () => {
    for (const [path, size] of [
      ['/', '4'],
      ['/made/up.js', '7'],
    ] as const) {
      const answer = await ask(path, { method: 'HEAD' });
      assert.equal(answer.status, 200, path);
      assert.equal(answer.headers.get('content-length'), size, path);
      assert.equal(answer.body, '', path);
    }
  });
});

describe('serveFolder: starting and stopping', () => {
  it('says so when there is no such folder', async () => {
    await assert.rejects(serveFolder(join(dir, 'nowhere')), /There is no folder at .*nowhere/);
    await assert.rejects(serveFolder(join(dir, 'secret.txt')), /There is no folder at/);
  });

  it('uses the port you ask for and fails when it is taken', async () => {
    const free = await serveFolder(join(dir, 'site'));
    const wanted = Number(new URL(free.url).port);
    await free.close();
    const mine = await serveFolder(join(dir, 'site'), { port: wanted });
    assert.equal(new URL(mine.url).port, String(wanted));
    await assert.rejects(serveFolder(join(dir, 'site'), { port: wanted }), { code: 'EADDRINUSE' });
    await mine.close();
  });

  it('ends open connections when it closes, and can be closed twice', async () => {
    const short = await serveFolder(join(dir, 'site'));
    const socket = connect(Number(new URL(short.url).port), '127.0.0.1');
    await new Promise((resolve) => socket.once('connect', resolve));
    // Half a request: without a push the server would wait for the rest.
    socket.write('GET / HTTP/1.1\r\n');
    const ended = new Promise((resolve) => socket.once('close', resolve));
    socket.on('error', () => {});
    await Promise.all([short.close(), short.close()]);
    await ended;
    await assert.rejects(fetch(short.url));
  });
});
