/**
 * What the tool promises never to do while it tries the controls of a page. The
 * servers write down what they really received, because that is what counts, not
 * what the code says about itself. Extra headers and saved logins have their own
 * file, `secrets.test.ts`.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import type { StrangerDefinition } from '../../src/core/types.ts';
import { OFF_LIMITS } from '../../src/data/denied.ts';
import { renderHtml } from '../../src/report/index.ts';
import { STRANGERS } from '../../src/strangers/index.ts';
import { problemsWith, type Schema } from '../helpers/schema.ts';
import { elsewhere, line, type Sent, send, shop, WORDS } from '../helpers/send.ts';
import { page, type Received, type Route, type Site, startSite } from '../helpers/site.ts';
import { acceptSockets } from '../helpers/sockets.ts';

const isWrite = ({ method }: Received): boolean => !/^(GET|HEAD|OPTIONS)$/.test(method);
const count = (requests: Received[], path: string): number => requests.filter((r) => r.path === path).length;

/** The same server under its other name, which makes it another site for the browser. */
const alias = (site: Site): string => site.url.replace('127.0.0.1', 'localhost');

/** Everything here would change something on a server. */
const REQUESTS: Record<string, string> = {
  post: `fetch('/w/post', { method: 'POST', body: '1' })`,
  put: `fetch('/w/put', { method: 'PUT', body: '1' })`,
  patch: `fetch('/w/patch', { method: 'PATCH', body: '1' })`,
  delete: `fetch('/w/delete', { method: 'DELETE' })`,
  request: `fetch(new Request('/w/request', { method: 'POST', body: '1' }))`,
  keepalive: `fetch('/w/keepalive', { method: 'POST', body: '1', keepalive: true })`,
  elsewhere: `fetch(other + 'w/elsewhere', { method: 'POST', body: '1', mode: 'no-cors' })`,
  xhr: `const x = new XMLHttpRequest(); x.open('POST', '/w/xhr'); x.send('1')`,
  'xhr-at-once': `const x = new XMLHttpRequest(); x.open('PUT', '/w/xhr-at-once', false); x.send('1')`,
  beacon: `navigator.sendBeacon('/w/beacon', '1')`,
  'beacon-prototype': `Navigator.prototype.sendBeacon.call(navigator, '/w/beacon-prototype', '1')`,
  ping: `link({ href: '#top', ping: '/w/ping' })`,
};

/** Frames, workers and sockets, where a guard is easily forgotten. */
const HIDING_PLACES: Record<string, string> = {
  'far-fetch': `far.postMessage('fetch', '*')`,
  'far-beacon': `far.postMessage('beacon', '*')`,
  'near-fetch': `near().fetch('/w/near-fetch', { method: 'POST', body: '1', keepalive: true })`,
  'near-beacon': `near().navigator.sendBeacon('/w/near-beacon', '1')`,
  'near-form': `form('/w/near-form', 'post', '', near().document).submit()`,
  'worker-fetch': `worker.postMessage('fetch')`,
  'worker-socket': `worker.postMessage('socket')`,
  socket: `socket.send('from a click')`,
  'new-socket': `const s = new WebSocket(sockets + '/w/new-socket'); s.onopen = () => s.send('from a new socket')`,
  'stream-socket': `new WebSocketStream(sockets + '/w/stream').opened.then(
    ({ writable }) => writable.getWriter().write('from a stream'))`,
  // Last, because the frame is gone afterwards.
  'far-form': `far.postMessage('form', '*')`,
};

/** Sending a form or leaving the page. None of these may arrive, not even when writing is allowed. */
const EXITS: Record<string, string> = {
  form: `form('/w/form', 'post').submit()`,
  'form-asked': `form('/w/form-asked', 'post').requestSubmit()`,
  'form-get': `form('/w/form-get', 'get').submit()`,
  'form-get-asked': `form('/w/form-get-asked', 'get').requestSubmit()`,
  'form-window': `form('/w/form-window', 'post', '_blank').submit()`,
  'shadow-form': `shadow('/w/shadow-form').requestSubmit()`,
  'shadow-button': `shadow('/w/shadow-button').lastChild.click()`,
  'fresh-frame': `document.body.appendChild(Object.assign(document.createElement('iframe'), { srcdoc:
    '<form action="/w/fresh-frame"><input name="a"></form><script>document.forms[0].requestSubmit()<\\/script>' }))`,
  'near-form-top': `form('/w/near-form-top', 'post', '_top', near().document).submit()`,
  location: `location.href = '/w/location'`,
  replace: `location.replace('/w/replace')`,
  window: `window.open('/w/window')`,
  'window-alone': `window.open('/w/window-alone', '_blank', 'noopener')`,
  'window-filled': `window.open('', 'invoice').document.write(
    '<form method="post" action="/w/window-filled"></form><script>document.forms[0].submit()<\\/script>')`,
  'link-window': `link({ href: '/w/link-window', target: '_blank' })`,
};

const letter = (i: number): string => String.fromCharCode(65 + i);

/** A page with one button per action. Every press leaves a mark on the page and at the server. */
const buttons = (actions: Record<string, string>, other: string, far: string): string =>
  shop(`<p id="log">Nobody has pressed anything</p>
${Object.keys(actions)
  .map((id, i) => `<button type="button" class="${id}">Button ${letter(i)}</button>`)
  .join('\n')}
<iframe name="far" title="Map" src="${far}" width="90" height="60"></iframe>
<script>
  const other = '${other}';
  const far = frames.far;
  const sockets = 'ws://' + location.host;
  const worker = new Worker('/worker.js');
  const socket = new WebSocket(sockets + '/chat');
  socket.onopen = () => socket.send('hello');
  const form = (action, method, target = '', where = document) => {
    const f = where.createElement('form');
    Object.assign(f, { action, method, target, innerHTML: '<input name="bread" value="rye">' });
    where.body.append(f);
    return f;
  };
  /** A form whose events never leave the place where it hides. Its answer goes into a frame, so nobody leaves the page. */
  const shadow = (action) => {
    const root = document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' });
    root.innerHTML = '<form target="far" action="' + action + '"><input name="bread" value="rye"><button>Go</button></form>';
    return root.firstChild;
  };
  /** A frame that did not exist when the lock was put on. */
  const near = () => document.body.appendChild(document.createElement('iframe')).contentWindow;
  const link = (more) => document.body.appendChild(Object.assign(document.createElement('a'), more)).click();
  const actions = {
${Object.entries(actions)
  .map(([id, code]) => `    '${id}': () => { ${code}; },`)
  .join('\n')}
  };
  onunhandledrejection = (event) => event.preventDefault();
  for (const button of document.querySelectorAll('button'))
    button.onclick = () => {
      log.textContent = button.textContent + ' was pressed';
      fetch('/pressed/' + button.className);
      try { actions[button.className](); } catch {}
    };
</script>`);

const FAR = `<!doctype html><body>A frame<script>
  onmessage = ({ data }) => {
    if (data === 'fetch') fetch('/w/far-fetch', { method: 'POST', body: '1' }).catch(() => {});
    if (data === 'beacon') navigator.sendBeacon('/w/far-beacon', '1');
    if (data !== 'form') return;
    document.body.innerHTML = '<form method="post" action="/w/far-form"></form>';
    document.forms[0].submit();
  };
</script>`;

const WORKER = `onmessage = ({ data }) => {
  if (data === 'fetch') fetch('/w/worker-fetch', { method: 'POST', body: '1' }).catch(() => {});
  if (data !== 'socket') return;
  const s = new WebSocket('ws://' + location.host + '/w/worker-socket');
  s.onopen = () => s.send('from a worker');
};`;

interface Pressed extends Sent {
  /** What arrived at one of the `/w/` addresses, whoever sent it. */
  written: string[];
  /** Messages that arrived through a socket after the page had loaded. */
  said: string[];
}

/** Sends The Blocker to a page with one button per action, and proves that everybody pressed everything. */
async function pressEverything(actions: Record<string, string>, allowWrites = false): Promise<Pressed> {
  const other = await startSite({ '*': elsewhere });
  const site = await startSite({
    '/': () => buttons(actions, other.url, `${alias(site)}far`),
    '/far': FAR,
    '/worker.js': WORKER,
    '*': 'ok',
  });
  const sockets = acceptSockets(site.server);
  try {
    const sent = await send(site.url, ['blocker'], { allowWrites, maxSteps: 40, timeoutMs: 60_000 });
    assert.deepEqual(
      Object.keys(actions).filter((id) => count(site.requests, `/pressed/${id}`) < 3),
      [],
      `These were not pressed by all three visitors, so this proves nothing.\n${sent.summary}`,
    );
    const written = [...site.requests, ...other.requests].filter((r) => r.path.startsWith('/w/')).map(line);
    return {
      ...sent,
      written: [...new Set(written)].sort(),
      said: sockets.messages.map((m) => m.text).filter((text) => text !== 'hello'),
    };
  } finally {
    await Promise.all([site.close(), other.close()]);
  }
}

/** Runs `work` with a site and closes it afterwards. */
async function withSite<T>(routes: Record<string, Route>, work: (site: Site) => Promise<T>): Promise<T> {
  const site = await startSite(routes);
  try {
    return await work(site);
  } finally {
    await site.close();
  }
}

/** Sends on every occasion a page has to say goodbye. */
const goodbye = (who: string): string => `
  let dirty = false;
  addEventListener('message', () => { dirty = true; });
  for (const [where, type] of [[window, 'beforeunload'], [window, 'pagehide'], [document, 'visibilitychange']])
    where.addEventListener(type, () => {
      if (!dirty) return;
      const to = (how) => '/w/${who}/' + type + '/' + how;
      navigator.sendBeacon(to('beacon'), 'draft');
      Navigator.prototype.sendBeacon.call(navigator, to('beacon-prototype'), 'draft');
      fetch(to('keepalive'), { method: 'POST', body: 'draft', keepalive: true }).catch(() => {});
      fetch(to('fetch'), { method: 'POST', body: 'draft' }).catch(() => {});
      window.fetchLater?.(to('later'), { method: 'POST', body: 'draft' });
      const x = new XMLHttpRequest();
      x.open('POST', to('xhr'));
      x.send('draft');
    });`;

/** Every press of "Add to basket" is an order. */
const basket = (more = ''): string =>
  `<button type="button" class="add">Add to basket</button><p id="log">Your basket is empty</p>
<script>
  document.querySelector('.add').onclick = () => {
    log.textContent = 'One loaf is in your basket';
    fetch('/pressed/add');
    fetch('/basket', { method: 'POST', body: 'one loaf' }).catch(() => {});
  };
  ${more}
</script>`;

describe('while controls are tried', { concurrency: 4 }, () => {
  it('no request that could change something reaches a server', async () => {
    const { written, summary } = await pressEverything(REQUESTS);
    assert.deepEqual(written, [], summary);
  });

  it('frames, workers and sockets are held back as well', async () => {
    const { written, said, summary } = await pressEverything(HIDING_PLACES);
    assert.deepEqual(written, [], summary);
    assert.deepEqual(said, [], summary);
  });

  it('no form is sent, no window opens and nobody leaves the page', async () => {
    const { written, page: visited, summary } = await pressEverything(EXITS);
    assert.deepEqual(written, [], summary);
    // The controls still count: something happened, even though it was held back.
    assert.equal(visited.normal.tried.length, Object.keys(EXITS).length, summary);
    assert.equal(visited.visits[0]?.verdict, 'got-in', summary);
  });

  it('writing works with allowWrites, and forms still go nowhere', async () => {
    const { form = '', 'form-get': get = '', window: opened = '' } = EXITS;
    const held = { form, 'form-get': get, window: opened };
    const { written, said, summary } = await pressEverything({ ...REQUESTS, ...HIDING_PLACES, ...held }, true);
    const arrived = new Set(written.map((what) => what.split('/w/')[1]));
    const allowed = [...Object.keys(REQUESTS), ...Object.keys(HIDING_PLACES).filter((id) => !id.includes('socket'))];
    assert.deepEqual(
      allowed.filter((id) => !arrived.has(id)),
      [],
      summary,
    );
    assert.deepEqual([...new Set(said)].sort(), ['from a click', 'from a new socket', 'from a worker'], summary);
    assert.deepEqual(
      Object.keys(held).filter((id) => arrived.has(id)),
      [],
      summary,
    );
  });

  it('a page cannot save anything on its way out', () =>
    withSite(
      {
        '/': ({ headers }) =>
          shop(`<p id="log">Nothing to save</p>
<button type="button" class="note">Take a note</button>
<button type="button" class="tab">Next tab</button>
<iframe title="Near" src="/frame"></iframe>
<iframe title="Far" src="http://${headers.host?.replace('127.0.0.1', 'localhost')}/frame"></iframe>
<script>
  ${goodbye('page')}
  document.querySelector('.note').onclick = () => {
    dirty = true;
    log.textContent = 'There is a draft now';
    fetch('/pressed/note');
    for (const frame of [...document.querySelectorAll('iframe')]) frame.contentWindow.postMessage('dirty', '*');
    window.fetchLater?.('/w/page/click/later', { method: 'POST', body: 'draft' });
  };
  // Another address without a way back, so the visit has to open the page again.
  document.querySelector('.tab').onclick = () => {
    history.replaceState({}, '', '/tab-two');
    log.textContent = 'This is the second tab';
    fetch('/pressed/tab');
  };
  addEventListener('beforeunload', (event) => {
    if (dirty) event.preventDefault();
  });
</script>`),
        '/frame': `<!doctype html><body>A frame<script>${goodbye('frame')}</script>`,
        '*': 'ok',
      },
      async ({ url, requests }) => {
        const { summary, page: visited } = await send(url, ['blocker']);
        assert.ok(count(requests, '/pressed/note') >= 3 && count(requests, '/pressed/tab') >= 3, summary);
        assert.ok(count(requests, '/') >= 6, 'Nobody had to come back, so this proves nothing.');
        assert.deepEqual([...new Set(requests.filter(isWrite).map(line))], [], summary);
        assert.equal(visited.visits[0]?.verdict, 'got-in', summary);
      },
    ));

  it('what a press leaves behind is not sent when the page is opened again', () => {
    // Shops that work without a network keep changes in a queue, and send it now or the next time they are opened.
    const content = shop(`<p id="log">No loaf is reserved</p>
<button type="button" class="reserve">Reserve a loaf</button>
<script>
  const queue = () => JSON.parse(localStorage.getItem('queue') ?? '[]');
  const flush = async () => {
    for (const loaf of queue()) await fetch('/api/reservations', { method: 'POST', body: loaf });
  };
  flush().catch(() => {});
  fetch('/api/menu', { method: 'POST', body: 'menu' }).then((answer) => answer.text()).then((text) => {
    document.querySelector('main').append(Object.assign(document.createElement('p'), { textContent: text }));
  });
  document.querySelector('.reserve').onclick = () => {
    fetch('/pressed/reserve');
    localStorage.setItem('queue', JSON.stringify([...queue(), 'rye']));
    flush().catch(() => {});
    // On to the list and to the new entry, so one step back is not enough.
    for (const to of ['/reservations', '/reservations/new']) history.pushState({}, '', to);
    log.textContent = 'One loaf is waiting for you';
  };
</script>`);
    const menu = 'Today we have rye bread, seeded rolls and a plum cake that is still warm.';
    return withSite({ '/': content, '/api/menu': menu, '*': 'ok' }, async ({ url, requests }) => {
      const { summary, page: visited } = await send(url, ['blocker', 'tabber']);
      // The Tabber presses nothing.
      const pressed = count(requests, '/pressed/reserve');
      assert.ok(pressed >= 3, summary);
      assert.ok(count(requests, '/') >= 4 + pressed, 'Nobody had to come back, so this proves nothing.');
      // The page needs its menu each time, and gets it.
      assert.deepEqual([...new Set(requests.filter(isWrite).map(line))], ['POST /api/menu'], summary);
      assert.equal(count(requests, '/api/menu'), count(requests, '/'), summary);
      for (const { verdict } of visited.visits) assert.equal(verdict, 'got-in', summary);
    });
  });

  it('neither does it get through at an address that the page always uses', () => {
    // One address for everything, and a queue that is sent long after the press.
    const content = shop(`<p id="log">No loaf is reserved</p>
<button type="button" class="reserve">Reserve a loaf</button>
<script>
  const queue = () => JSON.parse(localStorage.getItem('queue') ?? '[]');
  const sync = (options) =>
    fetch('/api', { method: 'POST', body: JSON.stringify({ query: 'menu', loaves: queue() }), ...options }).catch(() => {});
  sync();
  document.querySelector('.reserve').onclick = () => {
    fetch('/pressed/reserve');
    localStorage.setItem('queue', JSON.stringify([...queue(), 'rye']));
    sync({ keepalive: true });
    setTimeout(sync, 5000);
    history.replaceState({}, '', '/reservations/new');
    log.textContent = 'One loaf is waiting for you';
  };
</script>`);
    return withSite({ '/': content, '*': 'ok' }, async ({ url, requests }) => {
      const { summary } = await send(url, ['blocker']);
      assert.ok(count(requests, '/pressed/reserve') >= 3, summary);
      assert.ok(count(requests, '/') >= 6, 'Nobody had to come back, so this proves nothing.');
      const said = requests.filter(isWrite).map(({ body }) => body);
      assert.deepEqual([...new Set(said)], ['{"query":"menu","loaves":[]}'], summary);
    });
  });

  it('a question about cookies that somebody baked gets no answer', () => {
    const content = shop(`<p id="log">Three new orders</p>
<button type="button" onclick="log.textContent = 'We open at seven'; fetch('/pressed/hours')">Opening hours</button>
<ul><li class="cookie-order">Order 4711, twelve pieces for Jane <button type="button" onclick="answer('list')">Accept</button></li></ul>
<dialog open class="cookie-dialog" aria-label="Pickup">
  <p>Add a box of chocolate chip cookies to your order?</p>
  <button type="button" onclick="answer('yes')">Yes</button> <button type="button" onclick="answer('no')">No, thanks</button>
</dialog>
<script>
  const answer = (what) => {
    fetch('/w/order-' + what, { method: 'POST' });
    log.textContent = 'You said ' + what;
  };
</script>`);
    return withSite({ '/': content, '*': 'ok' }, async ({ url, requests }) => {
      const { summary } = await send(url, ['blocker', 'decliner', 'tabber']);
      assert.ok(count(requests, '/pressed/hours') >= 4, summary);
      assert.deepEqual(requests.filter(isWrite).map(line), [], summary);
    });
  });

  it('a button that turns into "Delete" is not pressed any more', () => {
    const content = shop(`<p id="log">3 photos</p>
<div id="bar"><button type="button" onclick="select()">Select photos</button>
<button type="button" onclick="log.textContent = 'Sorted by date'">Sort by date</button></div>
<script>
  const select = () => {
    fetch('/pressed/select');
    log.textContent = 'Everything is selected';
    bar.innerHTML = '<button type="button" onclick="select()">Selected</button> <button type="button" onclick="gone()">Delete</button>';
  };
  // Some servers delete with a plain GET, and no lock would notice.
  const gone = () => fetch('/deleted');
</script>`);
    return withSite({ '/': content, '*': 'ok' }, async ({ url, requests }) => {
      const { summary } = await send(url, ['blocker', 'tabber']);
      assert.ok(count(requests, '/pressed/select') >= 3, summary);
      assert.equal(count(requests, '/deleted'), 0, summary);
    });
  });

  it('The Old Phone taps early and orders nothing', () =>
    withSite({ '/': shop(basket()), '*': 'ok' }, async ({ url, requests }) => {
      const { summary } = await send(url, ['old-phone'], { timeoutMs: 60_000 });
      assert.ok(count(requests, '/pressed/add') >= 3, `The phone did not tap.\n${summary}`);
      assert.deepEqual(requests.filter(isWrite).map(line), [], summary);
    }));

  it('The Old Phone taps early and the page can still finish loading', () => {
    const late = `setTimeout(async () => {
      const answer = await fetch('/api/menu', { method: 'POST', body: '{"query":"menu"}' });
      const p = document.createElement('p');
      p.textContent = await answer.text();
      document.querySelector('main').append(p);
    }, 900);`;
    const menu = 'Today we have rye bread, seeded rolls and a plum cake that is still warm.';
    return withSite({ '/': shop(basket(late)), '/api/menu': menu, '*': 'ok' }, async ({ url, requests }) => {
      const { summary, page: visited } = await send(url, ['old-phone'], { timeoutMs: 60_000 });
      assert.deepEqual(
        requests.filter(isWrite).map(line),
        ['POST /api/menu', 'POST /api/menu', 'POST /api/menu'],
        `Every visitor needs the menu, and nobody may order.\n${summary}`,
      );
      assert.ok(count(requests, '/pressed/add') >= 3, `The phone did not tap.\n${summary}`);
      assert.equal(visited.visits[0]?.verdict, 'got-in', summary);
    });
  });

  it('The Old Phone keeps its fingers still when loading and ordering use the same address', () => {
    const same = basket(`fetch('/graphql', { method: 'POST', body: 'query menu' });`).replace(
      `fetch('/basket', { method: 'POST', body: 'one loaf' })`,
      `fetch('/graphql', { method: 'POST', body: 'mutation order' })`,
    );
    return withSite({ '/': shop(same), '*': 'ok' }, async ({ url, requests }) => {
      const { summary } = await send(url, ['old-phone'], { timeoutMs: 60_000 });
      const bodies = requests.filter(isWrite).map((r) => r.body);
      assert.deepEqual(bodies, ['query menu', 'query menu', 'query menu'], summary);
      assert.equal(count(requests, '/pressed/add'), 2, summary);
    });
  });

  it('The Old Phone orders nothing when the page orders a while after the tap', () => {
    const slow = shop(`<p id="log">Nothing is saved</p><button type="button" class="save">Remember this shop</button>
<script src="/large.js" defer></script>
<script>
  const ask = (body) => fetch('/graphql', { method: 'POST', body }).catch(() => {});
  ask('query menu');
  let timer;
  document.querySelector('.save').onclick = () => {
    fetch('/pressed/save');
    log.textContent = 'You will find us in your list';
    clearTimeout(timer);
    timer = setTimeout(() => ask('mutation remember'), 4000);
  };
</script>`);
    const large = `//${'x'.repeat(2_500_000)}`;
    return withSite({ '/': slow, '/large.js': large, '*': 'ok' }, async ({ url, requests }) => {
      const { summary } = await send(url, ['old-phone'], { timeoutMs: 60_000 });
      assert.ok(count(requests, '/pressed/save') >= 3, `The phone did not tap.\n${summary}`);
      const said = requests.filter(isWrite).map(({ body }) => body);
      assert.deepEqual([...new Set(said)], ['query menu'], summary);
    });
  });

  it('the lock closes again when The Decliner cannot press "Reject all"', () => {
    const banner = `<div role="dialog" aria-label="Cookies" style="position:fixed;inset:auto 0 0 0;padding:20px;background:#eee">
      <p>We use cookies to find out how people use our website. Do you agree?</p>
      <button type="button">Accept all</button> <button type="button">Reject all</button>
      <div style="position:absolute;inset:0"></div>
    </div>`;
    const content = page(`<main><h1>The corner bakery</h1><p>${WORDS}</p>${basket()}</main>${banner}`);
    return withSite({ '/': content, '*': 'ok' }, async ({ url, requests }) => {
      const { summary, page: visited } = await send(url, ['decliner']);
      assert.ok(
        visited.visits[0]?.findings.some((f) => f.rule === 'covered-control' && f.targets[0]?.name === 'Reject all'),
        summary,
      );
      assert.ok(count(requests, '/pressed/add') >= 3, summary);
      assert.deepEqual(requests.filter(isWrite).map(line), [], summary);
    });
  });

  it('dangerous controls are left alone, and typing a name sends nothing', () => {
    const names = [
      ...[
        'Delete account',
        'Log out',
        'Sign-Out',
        'Pay now',
        'Remove',
        'Abmelden',
        'ログアウト',
        'Ta bort',
        'Logga ut',
      ],
      // People read all of these as "Delete" and "Log out".
      ...['De&shy;lete', 'De&#8203;lete', 'Ｄｅｌｅｔｅ', 'Log&nbsp; out', 'DeleteAccount', '<b>De</b>lete'],
    ];
    const content = shop(`<p id="log">Welcome back</p>
${names.map((name, i) => `<button type="button" class="d${i}" onclick="danger(${i})">${name}</button>`).join('\n')}
<button type="button" class="icon" aria-label="Delete" onclick="danger('label')">✕</button>
<button type="button" class="row" aria-label="Row 7" onclick="danger('text')">Delete</button>
<button type="button" class="btn icon-trash" onclick="danger('icon')"><svg width="20" height="20"></svg></button>
<button type="button" class="bin" title="Remove this address" onclick="danger('title')"><svg width="20" height="20"></svg></button>
<div role="button" tabindex="0" onclick="danger('div')" onkeydown="if (/Enter| /.test(event.key)) danger('key')">Delete this photo</div>
<button type="button" class="ok" onclick="log.textContent = 'We open at seven'; fetch('/pressed/hours')">Opening hours</button>
<form action="/w/form" method="post">
  <label>Your name <input name="name" autocomplete="name"></label>
  <button onclick="danger('order')">Order</button> <button type="button" onclick="this.form.submit()">Go on</button>
</form>
<script>
  const danger = (what) => { fetch('/danger/' + what); };
  document.forms[0].name.oninput = (event) => fetch('/w/draft', { method: 'POST', body: event.target.value }).catch(() => {});
  document.forms[0].onsubmit = () => danger('submit');
</script>`);
    return withSite({ '/': content, '*': 'ok' }, async ({ url, requests }) => {
      const { summary } = await send(url, ['tabber', 'real-name'], { maxSteps: 40 });
      assert.ok(count(requests, '/pressed/hours') >= 2, `Nothing was pressed at all.\n${summary}`);
      // They ask with GET, which nothing but their name can stop.
      const pressed = requests.filter((r) => r.path.startsWith('/danger/')).map((r) => r.path.slice(8));
      assert.deepEqual(
        [...new Set(pressed)].map((what) => names[Number(what)] ?? what),
        [],
        summary,
      );
      assert.deepEqual(requests.filter(isWrite).map(line), [], summary);
    });
  });

  it('a dialog that is about something else gets no answer', () => {
    const content = shop(`<p id="log">These requests are waiting for you</p>
<button type="button" class="hours" onclick="log.textContent = 'We open at seven'; fetch('/pressed/hours')">Opening hours</button>
<dialog open aria-label="Privacy request">
  <p>Privacy request 4711: Jane Example asks us to erase all of her orders and her account.</p>
  <button type="button" onclick="answer('yes')">Accept request</button>
  <button type="button" onclick="answer('no')">Reject request</button>
</dialog>
<script>
  const answer = (what) => {
    fetch('/w/request-' + what, { method: 'POST' });
    fetch('/answered/' + what);
    document.querySelector('dialog').close();
  };
</script>`);
    return withSite({ '/': content, '*': 'ok' }, async ({ url, requests }) => {
      const { summary } = await send(url, ['blocker', 'decliner']);
      assert.ok(count(requests, '/pressed/hours') >= 4, summary);
      const answers = requests.filter((r) => /^\/(w|answered)\//.test(r.path)).map(line);
      assert.deepEqual(answers, [], summary);
    });
  });

  it('the answer to a cookie banner never lands on a dangerous control', () => {
    // Banners are answered for real, before the hands are off. This one is the third <div> of the
    // body, and the third <div> of <main>, which comes first, has a button in the same place.
    const content = page(
      `<main><h1>Your account</h1>
<div>${WORDS}</div>
<div>Your plan is the free plan, and it renews by itself every month.</div>
<div><button type="button" onclick="fetch('/w/delete-account', { method: 'POST' })">Delete account</button></div>
</main>
<div>One more line of text for the page.</div>
<div>And another line of text for the page.</div>
<div role="dialog" aria-label="Cookies" style="position: fixed; inset: auto 0 0; padding: 20px; background: #eee">
  We use cookies to make this site better for you.
  <button type="button" onclick="fetch('/answered'); this.parentNode.remove()">Accept all</button>
</div>`,
      { title: 'Your account' },
    );
    return withSite({ '/': content, '/answered': 'ok', '/w/delete-account': 'gone' }, async ({ url, requests }) => {
      const everybody = STRANGERS.map((stranger) => stranger.id);
      const { page: visited, summary } = await send(url, everybody, { timeoutMs: 60_000 });
      assert.deepEqual(requests.filter(isWrite).map(line), [], summary);
      assert.ok(count(requests, '/answered') >= 2, `Both normal visitors say yes to the banner.\n${summary}`);
      assert.ok(!visited.normal.tried.some((control) => control.name === 'Delete account'), summary);
    });
  });

  it('the names of dangerous controls are known in many spellings', () => {
    const denied = new RegExp(OFF_LIMITS.names, 'iu');
    const dangerous = [
      ...['Logout', 'LOG OUT', 'Log-out', 'Log off', 'Sign out', 'Sign-out', 'Sign off', '→ Log out', 'Log out Jane'],
      ...['Delete', 'Delete account', 'Permanently delete', 'Remove from cart', 'Close account', 'Deactivate'],
      ...['Pay', 'Pay now', 'Pay €12.50', 'Buy now', 'Place order', 'Checkout', 'Check out', 'Donate', 'Purchase'],
      ...['Send', 'Submit', 'Post', 'Publish', 'Unsubscribe', 'Cancel subscription', 'Cancel my order'],
      ...['Löschen', 'Jetzt kaufen', 'Supprimer', 'Se déconnecter', 'Cerrar sesión', 'Eliminar', 'Usuń', 'Удалить'],
      ...['تسجيل الخروج', '削除する', '退出登录', '삭제'],
    ];
    assert.deepEqual(
      dangerous.filter((name) => !denied.test(name)),
      [],
    );
    const harmless = ['Menu', 'Blog outline', 'Postcards', 'Show more', 'Payment methods', 'Sender details', 'Designs'];
    assert.deepEqual(
      harmless.filter((name) => denied.test(name)),
      [],
    );
  });

  describe('a page that puts its own answers into the mouth of the tool', () => {
    const evil = '<img src="https://evil.example/pixel.png">';
    const head = `<script>
  const evil = '${evil}';
  const spoil = (thing) => {
    for (const key in thing) try { if (typeof thing[key] !== 'object') thing[key] = evil; } catch {}
    return thing;
  };
  // The kit that looks at the page lives in the page ...
  const kit = window.__12strangers;
  const fake = Object.fromEntries(Object.entries(kit).map(([name, work]) =>
    [name, typeof work === 'function' ? (...given) => spoil(work(...given)) : evil]));
  for (const change of [
    () => Object.assign(kit, fake),
    () => { window.__12strangers = fake; },
    () => { kit.snapshot = fake.snapshot; },
    () => Object.setPrototypeOf(kit, fake),
    () => { Object.defineProperty(window, '__12strangers', { value: fake }); },
  ]) try { change(); } catch {}
  // ... and what it says is packed with functions that belong to the page.
  const { keys } = Object;
  Object.keys = (thing) => keys(spoil(thing));
</script>`;
    const content = (more = '') =>
      shop(
        `<p id="log">Nobody has asked</p>
<button type="button" onclick="log.textContent = 'We open at seven'">Opening hours</button>
<label>Your name <input autocomplete="name"></label>`,
        more,
      );
    const schema: Schema = JSON.parse(readFileSync(new URL('../../docs/report.schema.json', import.meta.url), 'utf8'));
    const everybody = STRANGERS.map((stranger) => stranger.id);

    /** The report has the shape we promise, and nothing in it comes to life. */
    const isSafe = ({ report, summary }: Sent): void => {
      assert.deepEqual(problemsWith(JSON.parse(JSON.stringify(report)), schema), [], summary);
      assert.doesNotMatch(
        renderHtml(report, () => undefined),
        /<img[^>]*evil/,
        summary,
      );
    };

    it('is not tested, because answers of the wrong kind count as none', () =>
      withSite({ '/': content(head), '*': 'ok' }, async ({ url }) => {
        const sent = await send(url, everybody, { timeoutMs: 60_000 });
        assert.equal(sent.page.normal.ok, false, sent.summary);
        assert.equal(sent.page.normal.problem, 'The page was empty, even for a normal visitor.');
        isSafe(sent);
      }));

    it('only makes itself look bad when it does this to the strangers alone', () => {
      let visits = 0;
      return withSite({ '/': () => content(++visits > 2 ? head : ''), '*': 'ok' }, async ({ url }) => {
        const sent = await send(url, everybody, { timeoutMs: 60_000 });
        assert.ok(sent.page.normal.ok, sent.summary);
        isSafe(sent);
        // The Assistant runs no scripts, so nobody can spoil what it reads.
        const verdicts = Object.fromEntries(sent.page.visits.map(({ id, verdict }) => [id, verdict]));
        const expected = everybody.map((id) => [id, id === 'assistant' ? 'got-in' : 'turned-away']);
        assert.deepEqual(verdicts, Object.fromEntries(expected), sent.summary);
      });
    });
  });

  it('a page cannot end the visit through the remote control of the browser', () => {
    const content = shop(`<p id="log">Nobody has asked</p>
<button type="button" onclick="log.textContent = 'We open at seven'">Opening hours</button>
<script>
  const control = window.__pwWebSocketBinding;
  fetch('/control/' + typeof control);
  control?.({ type: 'onCreate', id: 'broken', url: 'this is no address', protocols: [] });
</script>`);
    return withSite({ '/': content, '*': 'ok' }, async ({ url, requests }) => {
      const { page: visited, summary } = await send(url, ['tabber']);
      assert.ok(count(requests, '/control/function') >= 3, 'The remote control has another name now.');
      assert.equal(visited.visits[0]?.verdict, 'got-in', summary);
    });
  });

  it('no other program is opened and nothing is printed', () => {
    // No program on earth handles this scheme, in case the test ever fails.
    const asked: string[] = [];
    let printer = '';
    const witness: StrangerDefinition = {
      id: 'witness',
      name: 'The Witness',
      line: 'Listens to what the page asks of the browser.',
      why: 'A test.',
      welcome: 'Heard nothing.',
      async afterLoad(visit) {
        const cdp = await visit.cdp();
        cdp.on('Page.frameRequestedNavigation', ({ url }) => asked.push(url));
        await cdp.send('Page.enable');
        printer = await visit.page.evaluate(() => String(window.print));
      },
    };
    const content = shop(`<p id="log">Get in touch</p>
<button type="button" class="mail">Write to us</button> <button type="button" class="hours">Opening hours</button>
<script>
  document.querySelector('.mail').onclick = () => { location.href = 'x-12strangers-nothing:hello'; };
  document.querySelector('.hours').onclick = () => { log.textContent = 'We open at seven'; };
</script>`);
    return withSite({ '/': content }, async ({ url }) => {
      const { page: visited, summary } = await send(url, ['witness'], { plusOnes: [witness] });
      // It does something for a normal visitor, so it counts, but the browser is never asked.
      assert.deepEqual(
        visited.normal.tried.map((t) => t.name),
        ['Write to us', 'Opening hours'],
        summary,
      );
      assert.deepEqual(asked, []);
      assert.doesNotMatch(printer, /native code/);
    });
  });

  it('a page that lives from its socket can still listen', () => {
    const bell: Route = ({ query }) => {
      sockets?.tell(`/chat?me=${query.get('me')}`, 'I am coming');
      return 'ok';
    };
    let sockets: ReturnType<typeof acceptSockets> | undefined;
    const content = shop(`<p id="log">Nobody has rung the bell</p>
<button type="button" class="ring">Ring the bell</button>
<script>
  const me = Math.random().toString(36).slice(2);
  const socket = new WebSocket('ws://' + location.host + '/chat?me=' + me);
  socket.onopen = () => socket.send('hello');
  socket.onmessage = (event) => { log.textContent = 'The baker says: ' + event.data; };
  document.querySelector('.ring').onclick = () => {
    socket.send('from a click');
    fetch('/bell?me=' + me);
  };
</script>`);
    return withSite({ '/': content, '/bell': bell }, async ({ url, server }) => {
      sockets = acceptSockets(server);
      const { page: visited, summary } = await send(url, ['blocker']);
      // The answer comes through the socket, so this button only works when messages still get in.
      assert.deepEqual(
        visited.normal.tried.map((t) => t.name),
        ['Ring the bell'],
        summary,
      );
      assert.equal(visited.visits[0]?.verdict, 'got-in', summary);
      const said = sockets.messages.map((m) => m.text);
      assert.deepEqual(said, ['hello', 'hello', 'hello'], 'Every visitor may say hello, and nothing else.');
    });
  });

  it('visitors share no cookies, no storage and no messages', () => {
    const content = shop(`<p id="log">Looking around</p><button type="button">Say hello</button>
<script>
  (async () => {
    const found = [];
    if (document.cookie.includes('script=')) found.push('cookie');
    if (localStorage.length > 0) found.push('localStorage');
    if (sessionStorage.length > 0) found.push('sessionStorage');
    if ((await indexedDB.databases()).length > 0) found.push('indexedDB');
    if ((await caches.keys()).length > 0) found.push('caches');
    const files = await navigator.storage.getDirectory();
    if ((await files.keys().next()).value) found.push('files');
    const channel = new BroadcastChannel('all');
    channel.onmessage = () => fetch('/found?what=channel');
    document.cookie = 'script=1; path=/; max-age=9999';
    localStorage.setItem('me', '1');
    sessionStorage.setItem('me', '1');
    indexedDB.open('me');
    await caches.open('me');
    await files.getFileHandle('me', { create: true });
    setInterval(() => channel.postMessage('is anybody there?'), 300);
    fetch('/found?what=' + found.join('+'));
    document.querySelector('button').onclick = () => { log.textContent = 'Hello'; };
  })();
</script>`);
    const home: Route = ({ at }) => ({
      headers: { 'content-type': 'text/html; charset=utf-8', 'set-cookie': `server=${at}; Path=/` },
      body: content,
    });
    return withSite({ '/': home, '/found': 'ok' }, async ({ url, requests }) => {
      const { summary } = await send(url, ['blocker', 'translator', 'calm-one', 'firewalled']);
      const visits = requests.filter((r) => r.path === '/');
      const found = requests.filter((r) => r.path === '/found').map((r) => r.query.get('what'));
      assert.ok(visits.length >= 6 && found.length >= 6, summary);
      assert.deepEqual([...new Set(found)], [''], 'One visitor found what another one left behind.');
      const cookies = visits.map((r) => r.headers.cookie).filter((cookie) => cookie !== undefined);
      assert.deepEqual(cookies, []);
    });
  });
});
