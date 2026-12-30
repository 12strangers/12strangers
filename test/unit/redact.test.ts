import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cleanError, cleanText, cleanUrl, secretsIn, without } from '../../src/core/redact.ts';
import { timeOf } from '../helpers/fakes.ts';

/** Made-up secrets. Put together here, so that nobody's secret scanner takes them for real ones. */
const HEX = '9f8a7c6b5d4e3f2a1b0c9d8e7f6a5b4c';
const LETTERS = 'q7Rk2mXv9LpT4wYz8NbC3hJd6FsG1aEo5iUu';
const UUID = '550e8400-e29b-41d4-a716-446655440000';
const JWT = ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiIxMjM0NTY3ODkwIn0', 'dBjftJeZ4CVPmB92K27uhbUJU1p1rwW1'].join('.');
const JWE = [
  'eyJhbGciOiJkaXIiLCJlbmMiOiJBMTI4R0NNIn0',
  '',
  '48V1_ALb6US04U3b',
  '5eym8TW_c8SuK0ltJ3rpYIzOeDQz',
  'XFBo',
].join('.');

describe('cleanUrl', () => {
  it('hides a token that is only a part of a name in the path', () => {
    assert.equal(cleanUrl(`https://a.example/cart;jsessionid=${HEX}/end`), 'https://a.example/cart;jsessionid=…/end');
    assert.equal(cleanUrl(`https://a.example/bot12345:${LETTERS}`), 'https://a.example/bot12345:…');
    for (const plain of ['https://a.example/a;b=1/c:d', 'https://unpkg.example/react@18.2.0/index.js'])
      assert.equal(cleanUrl(plain), plain);
  });

  it('shows where a page is without the values in its address', () => {
    assert.equal(
      cleanUrl('https://shop.example/cart?session=s3cr3t&lang=en&lang=de#items'),
      'https://shop.example/cart?session=…&lang=…#items',
    );
    assert.equal(cleanUrl(new URL('http://localhost:3000/')), 'http://localhost:3000/');
  });

  it('drops a user name and password', () => {
    assert.equal(cleanUrl('https://anna:hunter2@shop.example/admin'), 'https://shop.example/admin');
  });

  it('hides parts of a path that look like a token', () => {
    for (const token of [HEX, LETTERS, UUID, UUID.toUpperCase(), JWT])
      assert.equal(cleanUrl(`https://shop.example/reset/${token}/new`), 'https://shop.example/reset/…/new', token);
  });

  it('keeps readable paths, also when there is a number in them', () => {
    for (const path of [
      '/',
      '/orders/12345',
      '/posts/10-tips-for-a-faster-website-in-2026',
      '/blog/2026-12-28-how-we-bake-our-sourdough',
      '/iphone-15-pro-vs-pixel-8a-camera-comparison',
      '/%C3%BCber-uns',
      '/docs/v2.1/getting_started',
    ])
      assert.equal(cleanUrl(`https://blog.example${path}`), `https://blog.example${path}`);
  });

  it('hides an email address in a path', () => {
    assert.ok(!cleanUrl('https://shop.example/confirm/anna.lee@mail.test/yes').includes('anna'));
    assert.ok(!cleanUrl('https://shop.example/confirm/anna.lee%40mail.test').includes('anna'));
  });

  it('keeps an anchor and the route of a small app, but not what is in it', () => {
    assert.equal(cleanUrl('https://app.example/#/settings/profile'), 'https://app.example/#/settings/profile');
    assert.equal(cleanUrl('https://app.example/#opening-hours'), 'https://app.example/#opening-hours');
    assert.equal(cleanUrl('https://app.example/#access_token=abc&state=1'), 'https://app.example/');
    assert.equal(cleanUrl(`https://app.example/#/reset/${HEX}`), 'https://app.example/#/reset/…');
  });

  it('hides a token that stands alone after the question mark', () => {
    assert.equal(cleanUrl(`https://shop.example/unsubscribe?${HEX}`), 'https://shop.example/unsubscribe?…');
  });

  it('shows at most six names', () => {
    const names = Array.from({ length: 30 }, (_, i) => `name${i}=1`).join('&');
    assert.equal(cleanUrl(`https://shop.example/?${names}`).split('&').length, 6);
  });

  it('does not print whole pictures or scripts', () => {
    assert.equal(cleanUrl('data:image/png;base64,iVBORw0KGgo='), 'data:…');
    assert.equal(cleanUrl(`blob:https://shop.example/${UUID}`), 'blob:…');
    assert.equal(cleanUrl('javascript:alert(document.cookie)'), 'javascript:…');
  });

  it('never fails, whatever a page puts into its addresses', () => {
    assert.equal(cleanUrl('not an address'), '[hidden]');
    assert.equal(cleanUrl(''), '[hidden]');
    for (const name of [`${'a'.repeat(39)}😀`, '\ud83d', '%', '%E0%A4%A', '\0', '='.repeat(9)])
      assert.match(cleanUrl(`https://shop.example/?${name}=1`), /^https:\/\/shop\.example\//, JSON.stringify(name));
  });
});

describe('cleanText', () => {
  it('hides secrets', () => {
    const secrets = {
      'a web token': JWT,
      'an encrypted web token': JWE,
      'a Stripe key': ['sk', 'live', LETTERS.slice(0, 24)].join('_'),
      'an API key': ['sk', 'proj', LETTERS].join('-'),
      'a GitHub token': ['ghp', LETTERS].join('_'),
      'a new GitHub token': ['github', 'pat', LETTERS].join('_'),
      'a GitLab token': ['glpat', LETTERS.slice(0, 20)].join('-'),
      'a Slack token': ['xoxb', '1234567890', LETTERS].join('-'),
      'an npm token': ['npm', LETTERS].join('_'),
      'an AWS key': ['AKIA', 'IOSFODNN7ABCDEFG'].join(''),
      'a Google key': ['AIza', LETTERS.slice(0, 35)].join(''),
      'an email address': 'anna.lee+bread@mail.bakery.test',
      'an email address with an umlaut': 'info@bäckerei-müller.test',
    };
    for (const [name, secret] of Object.entries(secrets)) {
      assert.equal(cleanText(`Cannot sign in with ${secret} today`), 'Cannot sign in with [hidden] today', name);
      assert.equal(cleanText(`{"value":"${secret}"}`), '{"value":"[hidden]"}', name);
    }
  });

  it('hides what comes after Bearer and Basic', () => {
    const basic = Buffer.from('anna:hunter2').toString('base64');
    assert.equal(cleanText(`Authorization: Bearer ${LETTERS} was refused`), 'Authorization: [hidden] was refused');
    assert.equal(cleanText(`authorization: basic ${basic}, 401`), 'authorization: [hidden], 401');
    assert.equal(cleanText('Authorization: Basic dXNlcjpwYXNz'), 'Authorization: [hidden]');
  });

  it('leaves ordinary words and code alone', () => {
    for (const text of [
      'Basic information about your order',
      'They pressed "Basic membership" twice and nothing happened.',
      'Basic JavaScript for bakers',
      'The bearer certificates are in the drawer.',
      '<a class="skip-to-main-content" href="#main">',
      '<div class="skeleton-loader-container">',
      '<div class="sk-loading-bars-wrapper-element">',
      '<nav id="npm-packages-overview-list">',
      '<button class="pk-button-primary-extra-large">',
      'Cannot find react-dom@18.2.0 in node_modules',
      '<img src="/pictures/logo@2x.png">',
      'Write to anna@example.com or follow @hearth.and.crumb',
      'Uncaught TypeError: fbq is not a function at HTMLButtonElement.<anonymous> (app.js:12:3)',
    ])
      assert.equal(cleanText(text), text);
  });

  it('cleans the addresses in a sentence and keeps the rest of it', () => {
    assert.equal(
      cleanText('Failed to load "https://api.shop.example/me?token=s3cr3t" (https://shop.example/a?b=c).'),
      'Failed to load "https://api.shop.example/me?token=…" (https://shop.example/a?b=…).',
    );
    assert.equal(
      cleanText('Failed to load https://unpkg.com/react@18.2.0/umd/react.production.min.js'),
      'Failed to load https://unpkg.com/react@18.2.0/umd/react.production.min.js',
    );
  });

  it('cleans the addresses of web sockets and addresses without a host', () => {
    for (const text of [
      "WebSocket connection to 'wss://api.shop.example/live?token=s3cr3t' failed",
      'Request failed: /api/me?token=s3cr3t&lang=en',
      'Request failed: GET ../me?lang=en&token=s3cr3t',
      'Unexpected route #access_token=s3cr3t&type=bearer',
    ])
      assert.ok(!cleanText(text).includes('s3cr3t'), cleanText(text));
  });

  it('shortens a long text and says so', () => {
    assert.equal(cleanText('a'.repeat(500), 10), `${'a'.repeat(9)}…`);
    assert.equal(cleanText('a'.repeat(10), 10), 'a'.repeat(10));
    assert.equal(cleanText('b'.repeat(1000)).length, 300);
  });

  it('never leaves half an emoji behind', () => {
    for (let max = 10; max < 14; max++) assert.ok(cleanText('😀'.repeat(20), max).isWellFormed(), String(max));
    // Somebody else may have cut the text before.
    assert.equal(cleanText(`They read "${'🥐🥐'.slice(0, 3)}…" and left. 🥐`), 'They read "🥐…" and left. 🥐');
  });

  it('puts everything on one line', () => {
    assert.equal(cleanText('  one\n\ttwo\u00a0 three\r\n'), 'one two three');
  });

  it('does not let a secret slip through because it was cut', () => {
    const token = ['ghp', LETTERS].join('_');
    for (let before = 250; before < 300; before++)
      assert.ok(!cleanText(`${'x '.repeat(before / 2)}${token}`).includes('ghp_q7'), `after ${before} characters`);
  });

  it('is quick, whatever a page sends', () => {
    const n = 200_000;
    const hostile: Record<string, string> = {
      'almost an email address': 'a.'.repeat(n / 2),
      'one long word': 'a'.repeat(n),
      'many at signs': 'a@'.repeat(n / 2),
      'an endless domain': `a@${'b.'.repeat(n / 2)}`,
      'encoded at signs': 'a%40b.'.repeat(n / 6),
      'almost web tokens': 'eyJ-'.repeat(n / 4),
      'web tokens without an end': 'eyJaaaaaaaaa.'.repeat(n / 13),
      'almost keys': 'sk-'.repeat(n / 3),
      'one endless key': `sk_${'a'.repeat(n)}`,
      'many bearers': 'bearer '.repeat(n / 7),
      'one bearer and a lot of nothing': `bearer${' '.repeat(n)}`,
      'a bearer without an end': `bearer ${'aB'.repeat(n / 2)}`,
      'addresses back to back': 'http://a/'.repeat(n / 9),
      'one endless address': `https://a.test/${'x-1/'.repeat(n / 4)}`,
      'question marks': '?a'.repeat(n / 2),
      'a lot of nothing': `a${' '.repeat(n)}b`,
    };
    for (const [name, text] of Object.entries(hostile)) {
      // The best of three, because other tests run at the same time.
      const ms = Math.min(...[1, 2, 3].map(() => timeOf(() => cleanText(text))));
      // A slow pattern would need minutes, and the computers of the CI are slow and shared.
      assert.ok(ms < 1500, `${name} took ${ms.toFixed()} ms`);
    }
  });
});

describe('cleanError', () => {
  it('keeps the first line of the message', () => {
    assert.equal(cleanError(new TypeError('fbq is not defined\n    at app.js:1:2')), 'fbq is not defined');
    assert.equal(cleanError('plain text\nmore'), 'plain text');
    assert.equal(cleanError(undefined), 'undefined');
    assert.equal(cleanError(new Error('')), '');
  });

  it('cleans it', () => {
    assert.equal(
      cleanError(new Error(`Token ${JWT} for https://shop.example/me?key=1 is too old`)),
      'Token [hidden] for https://shop.example/me?key=… is too old',
    );
  });
});

describe('secretsIn', () => {
  const page = [new URL('https://staging.bakery.example/shop')];
  const saved = (value: unknown) => ({ origins: [{ localStorage: [{ value: JSON.stringify(value) }] }] });

  it('finds what a run was trusted with', () => {
    const login = { cookies: [{ value: 's3cr3t-session' }], ...saved({ user: { token: 'abcdefgh12345678' } }) };
    const found = secretsIn({ authorization: 'Bearer hunter2-hunter2' }, login, [
      new URL('https://bakery.example/?invite=k3y-for-you'),
    ]);
    for (const secret of ['hunter2-hunter2', 's3cr3t-session', 'abcdefgh12345678', 'k3y-for-you'])
      assert.ok(found.includes(secret), secret);
  });

  it('finds a password that somebody made up', () => {
    assert.ok(secretsIn({ 'x-preview': 'croissant' }, {}, page).includes('croissant'));
  });

  it('reads the password in a Basic header, because everybody can', () => {
    const pair = 'baker:mein süßes brot';
    const headers = { authorization: `Basic ${Buffer.from(pair).toString('base64')}` };
    const found = secretsIn(headers, {}, page);
    assert.equal(without(found, `Hello baker, ${pair}`), 'Hello baker, [hidden]');
    assert.equal(without(found, 'You wrote mein süßes brot.'), 'You wrote [hidden].');
    assert.equal(without(found, 'No bread for baker'), 'No bread for baker');
  });

  it('knows how a secret looks in an address, in a form and in HTML', () => {
    const found = secretsIn({ 'x-preview': 'rye & spelt/7+1' }, {}, page);
    for (const written of [
      'rye & spelt/7+1',
      'rye%20%26%20spelt%2F7%2B1',
      'rye+%26+spelt%2F7%2B1',
      'rye &amp; spelt/7+1',
    ])
      assert.equal(without(found, `It was ${written}!`), 'It was [hidden]!', written);
  });

  it('leaves ordinary words alone', () => {
    const login = {
      cookies: [{ value: 'accepted' }, { value: 'en' }],
      ...saved({ country: 'Switzerland', theme: 'dark' }),
    };
    assert.deepEqual(secretsIn({}, login, page), []);
  });

  it('does not take the address of the page for a secret', () => {
    // Many apps remember where somebody was, or where their server is.
    const login = saved({ last: 'https://staging.bakery.example/shop', api: 'https://staging.bakery.example' });
    const headers = {
      'x-forwarded-host': 'staging.bakery.example',
      referer: 'https://staging.bakery.example/',
      'x-env': 'staging',
    };
    assert.deepEqual(secretsIn(headers, login, page), []);
    // Other pages of the site are no secret either. What stands behind the question mark can be one.
    const found = secretsIn({}, saved({ next: 'https://staging.bakery.example/cakes/1234?code=abcd1234efgh' }), page);
    assert.deepEqual(found, ['abcd1234efgh']);
  });
});

describe('secretsIn, with secrets inside of addresses', () => {
  const page = [new URL('https://staging.bakery.example/shop')];
  const saved = (value: unknown) => ({ origins: [{ localStorage: [{ value: JSON.stringify(value) }] }] });

  it('finds a secret in the path of an address', () => {
    // Whoever knows such an address may write to the chat of the team.
    const hook = 'https://hooks.chat.example/services/T0123/B0123/abcdefgh12345678';
    for (const secrets of [secretsIn({}, saved({ hook }), page), secretsIn({ 'x-callback': hook }, {}, page)]) {
      assert.equal(
        without(secrets, `Sent to ${hook}`),
        'Sent to https://hooks.chat.example/services/T0123/B0123/[hidden]',
      );
      assert.equal(without(secrets, 'The key is abcdefgh12345678.'), 'The key is [hidden].');
      // The rest of the address is made of ordinary words.
      assert.equal(without(secrets, 'Our services'), 'Our services');
    }
  });

  it('hides a key from a header even when it is also in the path of the page', () => {
    const open = [new URL('https://bakery.example/preview/cr0issant-key/')];
    assert.ok(secretsIn({ 'x-preview': 'cr0issant-key' }, {}, open).includes('cr0issant-key'));
  });
});

describe('without', () => {
  it('hides a secret wherever it stands', () => {
    const part = { title: 'Hello hunter2!', facts: [{ label: 'Text', value: 'hunter2 and hunter2' }], words: 3 };
    assert.deepEqual(without(['hunter2'], part), {
      title: 'Hello [hidden]!',
      facts: [{ label: 'Text', value: '[hidden] and [hidden]' }],
      words: 3,
    });
  });

  it('hides the beginning of a secret that was cut', () => {
    assert.equal(without(['abcdefgh12345678'], 'Your token is abcdefgh1234…'), 'Your token is [hidden]…');
    // Five letters give nothing away, and could be a word.
    assert.equal(without(['breadcrumb-1'], 'We bake bread…'), 'We bake bread…');
  });

  it('hides the beginning of a secret that starts with emoji', () => {
    assert.equal(without(['🥐🥐🥐🥐🥐🥐🥐🥐'], 'It is 🥐🥐🥐…'), 'It is [hidden]…');
  });

  it('hides a secret with quotes, line breaks and emoji in it', () => {
    for (const secret of ['pass"word\\1', 'päss🥐wörd', '🥐🥐🥐🥐🥐🥐🥐🥐'])
      assert.equal(without([secret], `It is ${secret}.`), 'It is [hidden].', secret);
  });

  it('hides a key in capitals, but takes a word only the way it was typed', () => {
    assert.equal(
      without(['abc-def-123'], 'YOUR KEY: ABC-DEF-123, Abc-d… ABC-DEF-1…'),
      'YOUR KEY: [hidden], Abc-d… [hidden]…',
    );
    assert.equal(without(['croissant'], 'Croissant or croissant?'), 'Croissant or [hidden]?');
  });

  it('takes no secret for a pattern', () => {
    for (const secret of ['a.c+1(2)[3]', '^12345$', '{1}|{2}\\d', '......1'])
      assert.equal(
        without([secret], `abcc12223 ${secret} 1234567 ddddddd`),
        'abcc12223 [hidden] 1234567 ddddddd',
        secret,
      );
  });

  it('never touches the words of the tool itself', () => {
    // Somebody may well send "X-Role: assistant".
    const visit = {
      id: 'assistant',
      verdict: 'turned-away',
      findings: [{ rule: 'ai-sees-nothing', severity: 'blocker', fingerprints: [{ id: '0123456789ab' }] }],
      shot: { file: 'shots/1-assistant-01-arrival.jpg', alt: 'assistant' },
    };
    const words = ['assistant', 'turned-away', 'ai-sees-nothing', 'blocker', '0123456789ab'];
    assert.deepEqual(without(words, visit), { ...visit, shot: { ...visit.shot, alt: '[hidden]' } });
  });

  it('is quick, even when the saved login is large', () => {
    const products = Array.from({ length: 4000 }, (_, i) => ({
      id: `product-${i}-${i * 7919}`,
      sku: `${i}-abcdefgh-${i}`,
    }));
    const secrets = secretsIn({}, { origins: [{ localStorage: [{ value: JSON.stringify(products) }] }] }, []);
    assert.ok(secrets.length > 5000, String(secrets.length));
    const part = Array.from({ length: 3000 }, (_, i) => ({ text: `Loaf number ${i} is ready and waits for you…` }));
    const took = timeOf(() => assert.deepEqual(without(secrets, part), part));
    assert.ok(took < 10_000, `${Math.round(took)} ms`);
  });
});

describe('the many ways to print a secret', () => {
  const hides = (headers: Record<string, string>, text: string): void =>
    assert.equal(without(secretsIn(headers, {}, []), `Hello ${text} there`), 'Hello [hidden] there');

  it('knows a value without the quotation marks around it', () => {
    hides({ Cookie: 'session="Ab12Cd34Ef56Gh78Ij"; theme=dark' }, 'Ab12Cd34Ef56Gh78Ij');
  });

  it('knows a value the way HTML and JSON write it', () => {
    const value = 'a"b<c>d&e-2026';
    hides({ 'X-Key': value }, 'a&quot;b&lt;c&gt;d&amp;e-2026');
    hides({ 'X-Key': value }, JSON.stringify(value).slice(1, -1));
  });

  it('hides the password of a database', () => {
    assert.equal(
      cleanText('No answer from postgres://app:S3cretPw99@db:5432/shop or redis://:hunter2@cache:6379/0'),
      'No answer from postgres://…@db:5432/shop or redis://…@cache:6379/0',
    );
    assert.equal(cleanText('See https://unpkg.example/react@18.2.0'), 'See https://unpkg.example/react@18.2.0');
  });

  it('stays quick with a text that is made to be slow', () => {
    for (const text of ['a.'.repeat(10_000), 'a://'.repeat(5000), `a://${'b'.repeat(20_000)}`])
      assert.ok(timeOf(() => cleanText(text)) < 1500, text.slice(0, 10));
  });
});
