import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import type { Visit } from '../../src/core/types.ts';
import { assistant, isAllowed } from '../../src/strangers/assistant.ts';
import { BAKERY, normalOf, timeOf, type VisitParts, visitOf } from '../helpers/fakes.ts';

/** Asks about one agent and says which of these addresses it may read. */
const allowed = (robots: string, agent: string, paths: string[]): string[] =>
  paths.filter((path) => isAllowed(robots, agent, path));

describe('isAllowed, with the examples of RFC 9309', () => {
  const SIMPLE = `User-Agent: *
Disallow: *.gif$
Disallow: /example/
Allow: /publications/

User-Agent: foobot
Disallow:/
Allow:/example/page.html
Allow:/example/allowed.gif

User-Agent: barbot
User-Agent: bazbot
Disallow: /example/page.html

User-Agent: quxbot
`;
  const PATHS = [
    '/',
    '/a.gif',
    '/a.gif?x=1',
    '/example/',
    '/example/page.html',
    '/example/allowed.gif',
    '/publications/',
  ];

  it('gives everybody without a group of their own the rules for all (5.1)', () => {
    assert.deepEqual(allowed(SIMPLE, 'somebot', PATHS), ['/', '/a.gif?x=1', '/publications/']);
  });

  it('gives a named agent only its own rules (5.1)', () => {
    assert.deepEqual(allowed(SIMPLE, 'foobot', PATHS), ['/example/page.html', '/example/allowed.gif']);
  });

  it('lets several agents share one group (5.1)', () => {
    const rest = PATHS.filter((path) => path !== '/example/page.html');
    assert.deepEqual(allowed(SIMPLE, 'barbot', PATHS), rest);
    assert.deepEqual(allowed(SIMPLE, 'bazbot', PATHS), rest);
  });

  it('allows everything to an agent whose group is empty (5.1)', () => {
    assert.deepEqual(allowed(SIMPLE, 'quxbot', PATHS), PATHS);
  });

  it('follows the most specific rule, wherever it stands (5.2)', () => {
    const rules = ['Allow: /example/page/', 'Disallow: /example/page/disallowed.gif'];
    for (const order of [rules, rules.toReversed()]) {
      const robots = ['User-Agent: foobot', ...order].join('\n');
      assert.equal(isAllowed(robots, 'foobot', '/example/page/disallowed.gif'), false);
      assert.equal(isAllowed(robots, 'foobot', '/example/page/other.gif'), true);
    }
  });

  it('prefers "allow" when both rules are equally specific (2.2.2)', () => {
    for (const rules of ['Allow: /page\nDisallow: /page', 'Disallow: /page\nAllow: /page'])
      assert.equal(isAllowed(`User-agent: *\n${rules}`, 'foobot', '/page'), true);
  });

  it('adds up all groups of the same agent (2.2.1)', () => {
    const robots = 'User-agent: foobot\nDisallow: /a\n\nUser-agent: *\nDisallow: /\n\nUser-agent: FooBot\nDisallow: /b';
    assert.deepEqual(allowed(robots, 'foobot', ['/a', '/b', '/c']), ['/c']);
  });

  it('compares names without and addresses with their case', () => {
    const robots = 'USER-AGENT: FOOBOT\nDISALLOW: /Private';
    assert.deepEqual(allowed(robots, 'FooBot', ['/Private/1', '/private/1']), ['/private/1']);
  });

  it('compares addresses the way they are encoded (2.2.2)', () => {
    for (const [rule, path] of [
      ['/foo/bar?baz=quz', '/foo/bar?baz=quz'],
      ['/foo/bar/ツ', '/foo/bar/%E3%83%84'],
      ['/foo/bar/%E3%83%84', '/foo/bar/%E3%83%84'],
      ['/foo/bar/%e3%83%84', '/foo/bar/%E3%83%84'],
      ['/foo/bar/%62%61%7A', '/foo/bar/baz'],
      ['/foo/bar/baz', '/foo/bar/%62%61%7A'],
      ['/über-uns', new URL('https://bakery.example/über-uns').pathname],
      ['/my cakes', new URL('https://bakery.example/my cakes').pathname],
    ] as const)
      assert.equal(isAllowed(`User-agent: *\nDisallow: ${rule}`, 'foobot', path), false, rule);
  });

  it('knows the three special characters (2.2.3)', () => {
    const says = (rule: string, path: string): boolean =>
      !isAllowed(`User-agent: *\nDisallow: ${rule}`, 'foobot', path);
    assert.ok(says('/this/*/exactly', '/this/path/exactly'));
    assert.ok(says('/this/*/exactly', '/this/longer/path/exactly/and/more'));
    assert.ok(!says('/this/*/exactly', '/this/exactly'));
    assert.ok(says('/path$', '/path'));
    assert.ok(!says('/path$', '/path/'));
    assert.ok(says('/*.php$', '/shop/index.php'));
    assert.ok(!says('/*.php$', '/shop/index.php?page=2'));
    assert.ok(says('*', '/'));
    assert.ok(says('/$', '/'));
    assert.ok(!says('/$', '/a'));
    // The end must not be counted twice.
    assert.ok(!says('/ab*ba$', '/aba'));
    assert.ok(says('/secret # and not /open', '/secret'));
    // As plain characters they are written encoded.
    assert.ok(says('/file-with-a-%2A.html', '/file-with-a-*.html'));
    assert.ok(!says('/file-with-a-%2A.html', '/file-with-a-star.html'));
    assert.ok(says('/foo-%24', '/foo-$'));
    assert.ok(says('/price$list', '/price$list'));
  });
});

describe('isAllowed, with files from real life', () => {
  it('allows everything when nothing is said', () => {
    for (const robots of [
      '',
      '\n\n',
      'User-agent: *\nDisallow:',
      'Disallow: /',
      'Sitemap: https://bakery.example/a.xml',
    ])
      assert.equal(isAllowed(robots, 'foobot', '/'), true, robots);
  });

  it('reads the file however its lines end', () => {
    for (const end of ['\n', '\r\n', '\r'])
      assert.equal(
        isAllowed(['User-agent: *', '# no robots', 'Disallow: /'].join(end), 'foobot', '/'),
        false,
        `${end}`,
      );
  });

  it('reads past a byte order mark, spaces and comments', () => {
    assert.equal(isAllowed('\uFEFFUser-agent : *  # all\n\t Disallow :  /  # keep out', 'foobot', '/'), false);
  });

  it('is not confused by other lines', () => {
    const robots =
      'User-agent: foobot\nCrawl-delay: 10\nSitemap: https://a.example/\nUser-agent: barbot\nhello\nDisallow: /';
    assert.equal(isAllowed(robots, 'foobot', '/'), false);
    assert.equal(isAllowed(robots, 'barbot', '/'), false);
    assert.equal(isAllowed(robots, 'bazbot', '/'), true);
  });

  it('does not take a longer or shorter name for its own', () => {
    const robots = 'User-agent: Claude-SearchBot\nDisallow: /\n\nUser-agent: Claude\nDisallow: /';
    assert.equal(isAllowed(robots, 'Claude-User', '/'), true);
    assert.equal(isAllowed(robots, 'Claude-SearchBot', '/'), false);
  });

  it('answers quickly, whatever the file says', () => {
    const agent = 'User-agent: *\n';
    for (const [name, robots] of [
      ['stars', `${agent}Disallow: /${'*a'.repeat(100_000)}$`],
      ['many rules', agent + 'Disallow: /*a*b*c$\n'.repeat(25_000)],
      ['many agents', 'User-agent: a\nDisallow: /\n'.repeat(18_000)],
      ['a wall of number signs', `${'#'.repeat(400_000)}\r`],
      ['spaces', `${agent}Disallow:${' '.repeat(400_000)}/x`],
      ['percent signs', `${agent}Disallow: /${'%'.repeat(400_000)}`],
    ] as const) {
      const took = timeOf(() => isAllowed(robots, 'foobot', `/${'a'.repeat(2000)}`));
      assert.ok(took < 1000, `${name}: ${Math.round(took)} ms`);
    }
  });
});

describe('the assistant', () => {
  const all = [
    ...BAKERY,
    'Our sourdough rests for two days before it goes into the oven.',
    'Rye, spelt and wheat come from three farms around the lake.',
    'On Saturdays there are cinnamon rolls until they are gone.',
    'Order by phone before noon and pick everything up on your way home.',
    'We close for two weeks in August, when the whole family goes camping.',
  ];

  /** What it reports about a page, a robots.txt and what it asked for. */
  async function report({ sees = all, robots, hidden = [], status = 200, server, ...rest }: Situation = {}) {
    const asked: string[] = [];
    const headers: Record<string, string>[] = [];
    const nobody = (): Response => {
      throw new TypeError('fetch failed');
    };
    const answer = server ?? (robots === undefined ? nobody : () => new Response(robots, { status }));
    const request = mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
      asked.push(url.href);
      headers.push(Object.fromEntries(new Headers(init.headers)));
      return answer(url.href);
    });
    const visit = visitOf({
      url: 'https://bakery.example/shop?page=2',
      text: sees,
      page: { evaluate: async () => hidden } as unknown as Visit['page'],
      ...rest,
    });
    const findings = await assistant.check?.(visit, normalOf({ text: all }));
    request.mock.restore();
    return {
      rules: findings?.map((finding) => finding.rule),
      titles: findings?.map((finding) => finding.title),
      asked,
      headers,
    };
  }
  interface Situation extends VisitParts {
    sees?: string[];
    robots?: string;
    hidden?: string[];
    status?: number;
    server?: (url: string) => Response;
  }

  it('has nothing to say about a page that is all there', async () => {
    assert.deepEqual((await report()).rules, []);
  });

  it('notices an empty shell and half a page', async () => {
    assert.deepEqual((await report({ sees: [] })).titles, ['It asked for the page and got no text at all.']);
    assert.deepEqual((await report({ sees: [] })).rules, ['ai-sees-nothing']);
    assert.deepEqual((await report({ sees: all.slice(0, 5) })).rules, ['ai-misses-content']);
    assert.deepEqual((await report({ sees: all.slice(0, 1) })).rules, ['ai-sees-nothing']);
  });

  it('counts text that waits in the HTML for a script', async () => {
    assert.deepEqual((await report({ sees: all.slice(0, 3), hidden: all.slice(3) })).rules, []);
  });

  it('says who is sent away, and by which file', async () => {
    const some = await report({ robots: 'User-agent: Claude-User\nUser-agent: PerplexityBot\nDisallow: /shop' });
    assert.deepEqual(some.titles, ['robots.txt asks PerplexityBot, Claude-User to stay out of this page.']);
    assert.deepEqual(some.asked, ['https://bakery.example/robots.txt']);
    const everybody = await report({ robots: 'User-agent: *\nDisallow: /' });
    assert.deepEqual(everybody.titles, ['robots.txt asks all of them to stay out of this page.']);
    // The question mark is part of the address.
    assert.deepEqual((await report({ robots: 'User-agent: *\nDisallow: /*?page=' })).rules, ['ai-not-welcome']);
  });

  it('does not mind crawlers that collect training data', async () => {
    const robots =
      'User-agent: GPTBot\nUser-agent: ClaudeBot\nUser-agent: CCBot\nUser-agent: Google-Extended\nDisallow: /';
    assert.deepEqual((await report({ robots })).rules, []);
  });

  it('expects nothing from a robots.txt that is not there', async () => {
    for (const status of [404, 403, 500])
      assert.deepEqual((await report({ robots: 'User-agent: *\nDisallow: /', status })).rules, []);
    // Many apps answer every address with their page.
    assert.deepEqual((await report({ robots: '\n<!doctype html>\nUser-agent: *\nDisallow: /' })).rules, []);
  });

  const CLOSED = 'User-agent: *\nDisallow: /';
  const goTo = (location: string): Response => new Response(null, { status: 302, headers: { location } });

  it('goes where the site sends everybody, and shows extra headers only at the address that was typed', async () => {
    const { rules, asked, headers } = await report({
      arrival: { url: 'https://www.bakery.example/shop' },
      options: { headers: { 'X-Preview': 'croissant' } },
      userAgent: 'Chrome 12strangers',
      server: (url) => (url.includes('www') ? new Response(CLOSED) : goTo('https://www.bakery.example/robots.txt')),
    });
    assert.deepEqual(rules, ['ai-not-welcome']);
    assert.deepEqual(asked, ['https://bakery.example/robots.txt', 'https://www.bakery.example/robots.txt']);
    assert.deepEqual(headers, [
      { 'user-agent': 'Chrome 12strangers', 'x-preview': 'croissant' },
      { 'user-agent': 'Chrome 12strangers' },
    ]);
  });

  it('cannot be sent to a machine that nobody asked for', async () => {
    for (const elsewhere of [
      ...['http://192.168.1.1/admin?reboot=1', 'http://localhost:9200/', 'https://cdn.example/robots.txt'],
      ...['https://bakery.example:8443/robots.txt', '//evil.example/', 'file:///etc/passwd', 'data:,User-agent:*'],
    ]) {
      const { rules, asked } = await report({
        server: (url) => (url === 'https://bakery.example/robots.txt' ? goTo(elsewhere) : new Response(CLOSED)),
      });
      assert.deepEqual([rules, asked], [[], ['https://bakery.example/robots.txt']], elsewhere);
    }
  });

  it('does not run in circles', async () => {
    const { rules, asked } = await report({ server: (url) => goTo(url) });
    assert.deepEqual([rules, asked.length], [[], 4]);
  });

  it('does not wait for the end of a file that has none', async () => {
    let sent = 0;
    let isOver = false;
    const endless = new ReadableStream({
      pull(stream) {
        sent += 64 * 1024;
        stream.enqueue(new Uint8Array(64 * 1024).fill(10));
      },
      cancel() {
        isOver = true;
      },
    });
    assert.deepEqual((await report({ server: () => new Response(endless) })).rules, []);
    assert.ok(isOver && sent < 1024 * 1024, `${sent} bytes`);
  });

  it('reads as much of the file as the standard asks for (2.5: at least 500 KiB)', async () => {
    const robots = `${'# a long story\n'.repeat(33_000)}User-agent: *\nDisallow: /`;
    assert.ok(robots.length > 490_000 && robots.length < 500 * 1024);
    assert.deepEqual((await report({ robots })).rules, ['ai-not-welcome']);
  });
});
