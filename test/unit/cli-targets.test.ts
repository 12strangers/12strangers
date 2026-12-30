import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import { after, describe, it } from 'node:test';
import { NobodyThere, openTargets, waitForServer } from '../../src/cli/targets.ts';
import { UsageError } from '../../src/core/options.ts';
import { emptyFolder, sweep } from '../helpers/fakes.ts';

const ROOM = emptyFolder('cli-targets');
const PROJECT = join(ROOM, 'project');
for (const folder of ['project/dist', 'project/empty', 'neighbor']) mkdirSync(join(ROOM, folder), { recursive: true });
for (const [name, content] of [
  ['project/dist/index.html', 'the start page'],
  ['project/dist/50% off & more #1.html', 'the page with a difficult name'],
  ['project/größe.HTM', 'the page with an umlaut'],
  ['project/notes.pdf', 'not a page'],
  ['neighbor/index.html', 'the page next door'],
] as const)
  writeFileSync(join(ROOM, name), content);
after(() => sweep(ROOM));

/** Opens some targets, reads what is there and closes them again. */
async function visit(...inputs: string[]) {
  const targets = await openTargets(inputs, PROJECT);
  const texts: string[] = [];
  try {
    for (const url of targets.urls) if (url.startsWith('http://127.')) texts.push(await (await fetch(url)).text());
  } finally {
    await targets.close();
  }
  return { ...targets, texts };
}
const complaintAbout = async (...inputs: string[]): Promise<string> => {
  try {
    const targets = await openTargets(inputs, PROJECT);
    await targets.close();
    return `(no complaint, but ${targets.urls})`;
  } catch (error) {
    assert.ok(error instanceof UsageError, String(error));
    return error.message;
  }
};

describe('openTargets', () => {
  it('leaves addresses as they are', async () => {
    const { urls, names } = await visit('https://bakery.example/a?b=c', 'bakery.example', 'localhost:3000/x');
    assert.deepEqual(urls, ['https://bakery.example/a?b=c', 'https://bakery.example/', 'http://localhost:3000/x']);
    assert.deepEqual(names, [undefined, undefined, undefined]);
  });

  it('serves a folder until the visit is over', async () => {
    const { urls, names, texts } = await visit('dist');
    assert.deepEqual(texts, ['the start page']);
    assert.deepEqual(names, ['./dist']);
    assert.match(urls[0] ?? '', /^http:\/\/127\.0\.0\.1:\d+\/$/);
    await assert.rejects(fetch(urls[0] ?? ''), 'the server is still there');
  });

  it('serves single pages, whatever they are called', async () => {
    const { names, texts } = await visit('dist/50% off & more #1.html', 'größe.HTM');
    assert.deepEqual(texts, ['the page with a difficult name', 'the page with an umlaut']);
    assert.deepEqual(names, ['./dist/50% off & more #1.html', './größe.HTM']);
  });

  it('keeps back what a single page has no business with', async () => {
    const read = async (input: string) => {
      const targets = await openTargets([input], PROJECT);
      const { status } = await fetch(new URL('/notes.pdf', targets.urls[0]));
      await targets.close();
      return { status, kept: targets.kept() };
    };
    assert.deepEqual(await read('größe.HTM'), { status: 404, kept: ['notes.pdf'] });
    // Whoever gives us a folder wants its files to be there.
    writeFileSync(join(PROJECT, 'dist/notes.pdf'), 'price list');
    assert.deepEqual(await read('dist'), { status: 200, kept: [] });
  });

  it('calls a folder by a name that does not give away where it is', async () => {
    const { names } = await visit(join(PROJECT, 'dist'), './dist/', '../neighbor');
    assert.deepEqual(names, ['./dist', './dist', '../neighbor']);
    const inside = await openTargets(['.'], join(PROJECT, 'dist'));
    await inside.close();
    assert.deepEqual(inside.names, ['.']);
  });

  it('keeps the order when folders and addresses are mixed', async () => {
    const { names } = await visit('dist', 'bakery.example', '../neighbor');
    assert.deepEqual(names, ['./dist', undefined, '../neighbor']);
  });

  it('says that there is nothing, instead of asking the internet', async () => {
    for (const input of ['./nope', '../nope', '/nope/nope', '.\\nope', resolve(PROJECT, 'nope', 'site')])
      assert.equal(await complaintAbout(input), `There is nothing at ${resolve(PROJECT, input)}.`, input);
  });

  it('does not take a missing folder or a mistyped command for an address', async () => {
    // Before "npm run build", "12strangers dist" must not open https://dist/.
    for (const input of ['build', 'out', 'dist2', '_site'])
      assert.equal(
        await complaintAbout(input),
        `There is no folder called "${input}" here. If it is an address, put http:// in front.`,
      );
    assert.deepEqual((await visit('localhost')).urls, ['http://localhost/']);
    assert.deepEqual((await visit('http://intranet')).urls, ['http://intranet/']);
  });

  it('guesses what was meant', async () => {
    for (const [input, guess] of [
      ['dmeo', 'There is no command and no folder called "dmeo". Did you mean demo?'],
      ['doctr', 'There is no command and no folder called "doctr". Did you mean doctor?'],
      ['3000', '"3000" is not a web address. Did you mean localhost:3000?'],
      [':8080', '":8080" is not a web address. Did you mean localhost:8080?'],
      ['5173/shop?a=b', '"5173/shop?a=b" is not a web address. Did you mean localhost:5173/shop?a=b?'],
      // --only blocker tabber
      ['tabber', '"tabber" is not a page. A list needs commas and no spaces, like --only blocker,tabber.'],
      [
        'dead-control',
        '"dead-control" is not a page. A list needs commas and no spaces, like --ignore low-contrast,tiny-text.',
      ],
      ['junit', '"junit" is not a page. A list needs commas and no spaces, like --format markdown,junit.'],
    ] as const)
      assert.equal(await complaintAbout(input), guess);
    // It is the usual name for a finished site, and one letter away from "list".
    await assert.rejects(openTargets(['dist'], join(PROJECT, 'empty')), /There is no folder called "dist" here/);
  });

  it('explains what it cannot open', async () => {
    assert.match(await complaintAbout('empty'), /^There is no index\.html in .*empty\. Build the site first/);
    assert.equal(await complaintAbout('notes.pdf'), 'notes.pdf is not a folder, an HTML file or an address.');
    assert.match(await complaintAbout('ftp://bakery.example'), /http/);
  });

  it('closes what it opened when a later target is wrong', async () => {
    const open = (): number => process.getActiveResourcesInfo().filter((name) => name === 'TCPServerWrap').length;
    const before = open();
    assert.match(await complaintAbout('dist', '../neighbor', './nope'), /^There is nothing at/);
    assert.equal(open(), before);
  });
});

describe('waitForServer', () => {
  it('goes on as soon as somebody answers, even with an error', async () => {
    const server = createServer((_, answer) => answer.writeHead(500).end());
    await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
    const { port } = server.address() as AddressInfo;
    try {
      await waitForServer([`http://127.0.0.1:${port}/`], 5);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  it('waits for a server that is still starting', async () => {
    const server = createServer((_, answer) => answer.end('ready'));
    await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
    const { port } = server.address() as AddressInfo;
    await new Promise((closed) => server.close(closed));
    const late = setTimeout(() => server.listen(port, '127.0.0.1'), 300);
    try {
      await waitForServer([`http://127.0.0.1:${port}/`], 10);
    } finally {
      clearTimeout(late);
      server.closeAllConnections();
      server.close();
    }
  });

  it('goes on when only some of the addresses answer', async () => {
    const server = createServer((_, answer) => answer.end('ready'));
    await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
    const { port } = server.address() as AddressInfo;
    try {
      await waitForServer(['http://127.0.0.1:1/', `http://127.0.0.1:${port}/`], 0.3);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  it('does not wait longer than it was told for a server that is slow to answer', async () => {
    const server = createServer(() => undefined);
    await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
    const { port } = server.address() as AddressInfo;
    const started = Date.now();
    try {
      await assert.rejects(waitForServer([`http://127.0.0.1:${port}/`], 0.5), NobodyThere);
      assert.ok(Date.now() - started < 3000, `It took ${Date.now() - started} ms.`);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  it('gives up and says where nobody was', async () => {
    // Nothing listens on port 1.
    await assert.rejects(
      waitForServer(['http://127.0.0.1:1/'], 0.2),
      new NobodyThere('I waited 0.2 seconds, and http://127.0.0.1:1/ did not answer.'),
    );
  });

  it('does not write a token into the log of a build', async () => {
    await assert.rejects(
      waitForServer(['http://127.0.0.1:1/reset?token=s3cr3t#s3cr3t=1'], 0.1),
      new NobodyThere('I waited 0.1 seconds, and http://127.0.0.1:1/reset?token=… did not answer.'),
    );
  });
});
