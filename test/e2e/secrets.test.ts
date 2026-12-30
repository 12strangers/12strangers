/**
 * What the tool is trusted with: extra headers, saved logins, and pages that only
 * members can see. Headers and cookies may reach the tested site and nobody else,
 * and nothing that is secret may be left in the files people share.
 */

import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { secretsIn, without } from '../../src/core/redact.ts';
import { cli, command, filesBelow, inFolder } from '../helpers/cli.ts';
import { elsewhere, line, type Sent, send, shop, WORDS } from '../helpers/send.ts';
import { page, type Received, type Route, type Site, startSite } from '../helpers/site.ts';

const SECRET = 'S3CRET-hunter2-9f2c';
const headers = { 'X-Secret': SECRET, authorization: `Bearer ${SECRET}` };

const knowsTheSecret = ({ headers: sent, query, body }: Received): boolean =>
  JSON.stringify([sent, [...query], body]).includes(SECRET);

/** The same server under its other name, which makes it another origin. */
const alias = (site: Site): string => site.url.replace('127.0.0.1', 'localhost');

interface Seen extends Sent {
  home: Received[];
  other: Received[];
}

/** Sends The Blocker with secret headers to a site that has something to do with another one. */
async function visitWithHeaders(start: string, routes: (other: string) => Record<string, Route>): Promise<Seen> {
  const stranger = await startSite({ '*': elsewhere });
  const site = await startSite(routes(alias(stranger)));
  try {
    const sent = await send(new URL(start, site.url).href, ['blocker'], { headers });
    return { ...sent, home: site.requests, other: stranger.requests };
  } finally {
    await Promise.all([site.close(), stranger.close()]);
  }
}

function onlyHomeKnows({ home, other, summary }: Seen): void {
  assert.deepEqual(other.filter(knowsTheSecret).map(line), [], `Somebody else got the headers.\n${summary}`);
  assert.deepEqual(home.filter((r) => !knowsTheSecret(r)).map(line), [], `Home did not get the headers.\n${summary}`);
}

const paths = (requests: Received[]): string[] => [...new Set(requests.map((r) => r.path))].sort();

describe('extra headers', { concurrency: 4 }, () => {
  it('are there on every hop when the start page redirects within the site', async () => {
    const seen = await visitWithHeaders('/', () => ({
      '/': { status: 302, headers: { location: '/en' } },
      '/en': { status: 308, headers: { location: '/en/' } },
      '/en/': shop('<p>Welcome in.</p>'),
    }));
    onlyHomeKnows(seen);
    assert.ok(seen.page.normal.ok, seen.summary);
    assert.deepEqual(paths(seen.home), ['/', '/en', '/en/']);
  });

  it('stay behind when the start page redirects to another site', async () => {
    const seen = await visitWithHeaders('/login', (other) => ({
      '/login': { status: 302, headers: { location: `${other}sign-in` } },
    }));
    onlyHomeKnows(seen);
    assert.ok(paths(seen.other).includes('/sign-in'), 'The redirect was never followed, so nothing was tested.');
  });

  it('stay behind when a script, a picture, a frame, a style sheet or data is redirected to another site', async () => {
    const parts = ['data', 'frame', 'lib.js', 'pixel.png', 'style.css', 'xhr'];
    const seen = await visitWithHeaders('/', (other) => ({
      '/': shop(
        `<img src="/go/pixel.png" alt="" width="90" height="90"><iframe src="/go/frame" title="Map"></iframe>
         <p id="news">Loading</p>
         <script src="/go/lib.js"></script>
         <script>
           fetch('/go/data').then((r) => r.text()).then(() => { news.textContent = 'The news has arrived'; });
           const x = new XMLHttpRequest(); x.open('GET', '/go/xhr'); x.send();
         </script>`,
        '<link rel="stylesheet" href="/go/style.css">',
      ),
      ...Object.fromEntries(
        parts.map((name) => [`/go/${name}`, { status: 302, headers: { location: `${other}${name}` } }]),
      ),
    }));
    onlyHomeKnows(seen);
    assert.ok(seen.page.normal.ok, seen.summary);
    assert.deepEqual(
      paths(seen.other),
      parts.map((name) => `/${name}`),
      'Every one of them has to arrive elsewhere, or this proves nothing.',
    );
  });

  it('are not sent to other hosts, to other ports, or to the same port under another name', async () => {
    const stranger = await startSite({ '*': elsewhere });
    const home: Route = (request) =>
      request.path === '/'
        ? shop(
            [stranger.url, alias(stranger), alias(site)]
              .map((there) => `<img src="${there}pixel.png" alt=""><script src="${there}lib.js"></script>`)
              .join(''),
          )
        : elsewhere(request);
    const site = await startSite({ '*': home });
    try {
      const { summary } = await send(site.url, ['blocker'], { headers });
      const calledBy = (host: string): Received[] => site.requests.filter((r) => r.headers.host?.startsWith(host));
      assert.ok(calledBy('localhost').length > 0 && stranger.requests.length > 0, summary);
      assert.deepEqual([...stranger.requests, ...calledBy('localhost')].filter(knowsTheSecret).map(line), [], summary);
      assert.ok(calledBy('127.0.0.1').every(knowsTheSecret), summary);
    } finally {
      await Promise.all([site.close(), stranger.close()]);
    }
  });
});

/** Everything here is made up. Put together at run time, so that no secret scanner takes it for real. */
const TOKEN = ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiI0MiJ9', 'dBjftJeZ4CVPmB92K27uhbUJU1p1r'].join('.');
const SECRETS = {
  'the saved cookie': 'c00kie-of-jane-7d1f',
  'the saved storage': 'st0rage-of-jane-5b3a',
  'a header': 'plain-header-value-77aa',
  'the bearer token': 'bearer-t0ken-of-jane-1c9e',
  'a value in the address': 'invite-c0de-31337',
  'an email address in the address': 'jane.query@bakery-secrets.test',
  'an email address on the page': 'jane.doe@bakery-secrets.test',
  'a token on the page': TOKEN,
  'an API key on the page': `sk_live_${'4eC39HqLyjWDarjtT1zdp7dc'}`,
  'a value in a link': 'signed-l1nk-0042',
};

/** The same text in the ways it could hide in a file. */
const disguises = (text: string): string[] => [
  text,
  encodeURIComponent(text),
  JSON.stringify(text).slice(1, -1),
  text.replaceAll('-', '\\-').replaceAll('.', '\\.').replaceAll('_', '\\_'),
  Buffer.from(text).toString('base64').replace(/=+$/, ''),
];

const found = (where: string, text: string): string[] =>
  Object.entries(SECRETS)
    .filter(([, secret]) => disguises(secret).some((shape) => text.toLowerCase().includes(shape.toLowerCase())))
    .map(([what]) => `${what} is in ${where}`);

/**
 * A members' page that is careless in every way: it prints what the browser sent, puts
 * secrets into its title, its buttons, its links and its errors, and breaks for everybody.
 */
const members: Route = ({ headers: sent, query }) => {
  if (!sent.cookie?.includes(SECRETS['the saved cookie'])) return { status: 302, headers: { location: '/login' } };
  const email = SECRETS['an email address on the page'];
  const key = SECRETS['an API key on the page'];
  const link = `/files/invoice?signature=${SECRETS['a value in a link']}`;
  return page(
    `<main><h1>Hello ${email}</h1><p>${WORDS}</p>
<p id="session"></p>
<p class="dim">You are ${email} and your key is ${key}</p>
<p>You sent ${sent['x-plain']}, ${sent.authorization} and ${sent.cookie}</p>
<p>You were invited by ${query.get('email')} with ${query.get('code')}</p>
<div onclick="log.textContent = 'Opened for ${email}'" style="cursor:pointer">Messages of ${email} with ${TOKEN}</div>
<button type="button" id="copy" onclick="copied()">Show ${key}</button>
<button type="button" onclick="log.textContent = 'Nice'"><img src="/photo/${email}.png?key=${key}" width="40" height="40"></button>
<a href="${link}" onclick="event.preventDefault(); log.textContent = 'Invoice'">Invoice for ${email}</a>
<img src="/avatars/${email}.png?signature=${SECRETS['a value in a link']}" width="80" height="80">
<form action="/profile?signature=${SECRETS['a value in a link']}"><input placeholder="${email}"><input name="email" type="email" value="${email}"></form>
<pre style="width:900px">${link} ${email} ${TOKEN} ${key}</pre>
<p id="log">Nothing yet</p></main>
<div role="dialog" aria-label="Cookies" style="position:fixed;inset:auto 0 0 0;background:#fff;padding:20px">
  <p>We use cookies for ${email}. Do you agree?</p><button type="button" onclick="this.parentElement.remove()">Accept all</button>
</div>
<script>
  session.textContent = 'Signed in with ' + localStorage.getItem('session') + ' and ' + document.cookie;
  const everything = '${email} ${TOKEN} ${key} ' + document.cookie + ' ' + localStorage.getItem('session') + ' at ' + location.href
    + ' with ${sent['x-plain']} and ${sent.authorization}';
  console.error('Could not load ' + everything);
  const copied = () => { log.textContent = 'This is the key: ${key}'; };
  setTimeout(() => { throw new Error('Always broken for ' + everything); });
  fetch('https://www.google-analytics.com/g/collect?email=${email}&key=${key}').catch(() => {
    document.querySelector('#copy').onclick = () => { throw new Error('Only broken when blocked: ' + everything); };
    throw new Error('Tracker is missing for ' + everything);
  });
</script>`,
    {
      title: `Inbox of ${email} (${key})`,
      head: `<style>@media (prefers-color-scheme: dark) { body { background: #111; color: #eee } .dim { color: #161616 } }</style>`,
    },
  );
};

const state = (site: Site): string => {
  const origin = new URL(site.url).origin;
  const cookie = { name: 'session', value: SECRETS['the saved cookie'], domain: '127.0.0.1', path: '/' };
  return JSON.stringify({
    cookies: [{ ...cookie, expires: -1, httpOnly: false, secure: false, sameSite: 'Lax' }],
    origins: [{ origin, localStorage: [{ name: 'session', value: SECRETS['the saved storage'] }] }],
  });
};

describe('a page behind a login', { concurrency: 4 }, () => {
  it('may repeat what it was sent, whole, decoded or cut short', () => {
    const login = {
      cookies: [{ value: 's%3Aabc123%2Fdef' }, { value: 'accepted' }, { value: 'de' }],
      origins: [{ localStorage: [{ value: '{"token":"t0ken-1234567","city":"Zürich"}' }] }, {}],
    };
    const secrets = secretsIn(
      { 'x-door': 'open-sesame', authorization: 'Bearer let-me-in', cookie: 'a=1; sid=9f8e7d6c5b' },
      login,
      [new URL('https://shop.test/?q=sourdough&key=k3y-in-address')],
    );
    const hide = (text: string): string => without(secrets, { text }).text;
    assert.equal(hide('s%3Aabc123%2Fdef or s:abc123/def'), '[hidden] or [hidden]');
    assert.equal(hide('t0ken-1234567, 9f8e7d6c5b, k3y-in-address'), '[hidden], [hidden], [hidden]');
    assert.equal(hide('Say open-sesame, then let-me-in'), 'Say [hidden], then [hidden]');
    assert.equal(hide('"Show t0ken-12…" and "Show t0ken-1234567"'), '"Show [hidden]…" and "Show [hidden]"');
    const harmless = 'You accepted. We ship sourdough from Zürich to Bern… and to t0k…';
    assert.equal(hide(harmless), harmless);
  });

  it('is not visited when the saved login is missing or broken', () =>
    inFolder('login', async (folder) => {
      writeFileSync(join(folder, 'empty.json'), '{}');
      writeFileSync(join(folder, 'broken.json'), '{"cookies": [');
      for (const file of ['missing.json', 'empty.json', 'broken.json']) {
        const { code, err, all } = await cli(folder, ['http://127.0.0.1:9/', '--storage-state', file]);
        assert.equal(code, 2, all);
        assert.match(err, new RegExp(`There is no saved login in .*${file}`), all);
      }
    }));

  it('is open for every visitor, and nothing secret is in anything the tool writes or says', () =>
    inFolder('secrets', async (folder) => {
      const site = await startSite({ '/inbox': members, '/login': shop('<p>Please sign in.</p>'), '*': 'ok' });
      try {
        writeFileSync(join(folder, 'login.json'), state(site));
        const query = `code=${SECRETS['a value in the address']}&email=${encodeURIComponent(SECRETS['an email address in the address'])}`;
        // In this process, because the page has a tracker, and nobody may call the real one.
        const ran = await command(folder, [
          `${site.url}inbox?${query}`,
          ...['--storage-state', 'login.json', '--out', 'report', '--baseline', 'known.json', '--update-baseline'],
          ...['--header', `x-plain: ${SECRETS['a header']}`],
          ...['--header', `authorization: Bearer ${SECRETS['the bearer token']}`],
          ...['--format', 'markdown,junit,badge,card,text,agent', '--skip', 'old-phone,calm-one', '--timeout', '60'],
        ]);
        assert.equal(ran.code, 0, ran.all);
        const visits = site.requests.filter((r) => r.path === '/inbox');
        assert.ok(visits.length >= 12, ran.all);
        assert.deepEqual(
          visits.filter((r) => !r.headers.cookie?.includes(SECRETS['the saved cookie'])).map(line),
          [],
          'Somebody was not signed in.',
        );
        assert.equal(site.requests.filter((r) => r.path === '/login').length, 0);

        const files = filesBelow(folder);
        files.delete('login.json');
        for (const name of [
          'index.html',
          'report.json',
          'summary.md',
          'junit.xml',
          'badge.svg',
          'share.txt',
          'agent.md',
        ])
          assert.ok(files.has(`report/${name}`), `There is no ${name}.\n${ran.all}`);
        const leaks = [
          ...found('the terminal', ran.out),
          ...found('the progress', ran.err),
          ...[...files].flatMap(([name, content]) => [
            ...found(`the name of ${name}`, name),
            ...found(name, content.toString('utf8')),
          ]),
        ];
        assert.deepEqual(leaks, []);
        // The report is about this page, so there has to be something in it that could have leaked.
        assert.ok(
          (
            files
              .get('report/report.json')
              ?.toString('utf8')
              .match(/\[hidden\]/g) ?? []
          ).length > 5,
        );
      } finally {
        await site.close();
      }
    }));
});
