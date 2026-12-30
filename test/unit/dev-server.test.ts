import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { devServerOf } from '../../src/core/dev-server.ts';
import { requestOf, visitOf } from '../helpers/fakes.ts';

const serverOf = (...urls: string[]): string | undefined =>
  devServerOf(visitOf({ requests: urls.map((url) => requestOf(url)) }));

describe('devServerOf', () => {
  it('recognizes a site that is still being worked on', () => {
    for (const [name, url] of [
      ['Vite', 'http://localhost:5173/@vite/client'],
      ['Vite', 'http://localhost:5173/@react-refresh'],
      ['Vite', 'https://staging.bakery.example/@vite/client'],
      ['Next.js', 'http://localhost:3000/_next/static/development/_buildManifest.js'],
      ['Next.js', 'http://localhost:3000/_next/webpack-hmr?page=/'],
      [
        'Next.js',
        'http://localhost:3000/_next/static/chunks/%5Bturbopack%5D_browser_dev_hmr-client_hmr-client_ts_1.js',
      ],
      ['Next.js', 'http://localhost:3000/_next/static/chunks/[turbopack]_browser_dev_1.js'],
      ['webpack', 'http://localhost:8080/main.3f2a1b.hot-update.js'],
      ['webpack', 'http://localhost:3000/sockjs-node/info?t=1'],
      ['webpack', 'http://localhost:3000/static/js/bundle.js'],
      ['webpack', 'http://127.0.0.1:8080/bundle.js'],
    ] as const)
      assert.equal(serverOf('http://localhost/', url), name, url);
  });

  it('does not take a finished site for one', () => {
    assert.equal(serverOf(), undefined);
    for (const url of [
      'https://bakery.example/assets/index-4f2a1b.js',
      'https://bakery.example/_next/static/chunks/main-app-4f2a1b.js',
      'https://bakery.example/_next/static/xYz123/_buildManifest.js',
      // Finished sites have a file with this name as well, for example cal.com and notion.com.
      'https://bakery.example/_next/static/chunks/turbopack-2x196ipvdy2gb.js',
      'https://bakery.example/_next/static/immutable/chunks/turbopack-1_ak2j2opwcyt.js',
      'https://bakery.example/static/js/main.4f2a1b.js',
      // Some people call the finished file like this as well.
      'https://bakery.example/bundle.js',
      'http://localhost:3000/dist/app.js',
      'http://localhost:3000/bundle.js.map',
    ])
      assert.equal(serverOf(url), undefined, url);
  });
});
