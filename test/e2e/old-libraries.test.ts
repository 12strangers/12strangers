/**
 * Pages that change the language they run in. Prototype.js and MooTools added methods to
 * every array, string and element, years before browsers had their own, and thousands of
 * shops still run on them. The tool works inside of the page, so it has to live with that.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { run } from '../../src/core/run.ts';
import type { PageReport } from '../../src/core/types.ts';
import { shop } from '../helpers/send.ts';
import { fakeInternet, startSite } from '../helpers/site.ts';

const CONTROLS = `<p id="log">Nothing yet</p>
<button type="button" class="hours">Opening hours</button> <button type="button" class="menu">Show the menu</button>
<script>
  document.querySelector('.hours').onclick = function () { document.getElementById('log').textContent = 'We open at seven'; };
  document.querySelector('.menu').onclick = function () { document.getElementById('log').textContent = 'Rye and wheat'; };
</script>`;

/** What these libraries do to the browser, written down from their documentation. Nothing of their code is in here. */
const LIBRARIES = `
  var A = Array.prototype, S = String.prototype, E = Element.prototype;
  // Prototype.js: every collection gets the same methods, and some names mean something else today.
  A.each = function (f, self) { for (var i = 0; i < this.length; i++) f.call(self, this[i], i); return this; };
  A.map = A.collect = function (f, self) { var out = []; this.each(function (v, i) { out.push(f ? f.call(self, v, i) : v); }); return out; };
  A.filter = A.findAll = A.select = function (f, self) { var out = []; this.each(function (v, i) { if (f.call(self, v, i)) out.push(v); }); return out; };
  A.find = A.detect = function (f, self) { for (var i = 0; i < this.length; i++) if (f.call(self, this[i], i)) return this[i]; };
  A.some = A.any = function (f, self) { for (var i = 0; i < this.length; i++) if (f ? f.call(self, this[i], i) : this[i]) return true; return false; };
  A.every = A.all = function (f, self) { for (var i = 0; i < this.length; i++) if (!(f ? f.call(self, this[i], i) : this[i])) return false; return true; };
  A.includes = A.include = A.member = function (v) { return this.indexOf(v) !== -1; };
  A.entries = A.toArray = A.clone = function () { return [].concat(this); };
  A.reduce = function () { return this.length > 1 ? this : this[0]; };
  A.flatten = function () { var out = []; this.each(function (v) { if (Array.isArray(v)) out = out.concat(v.flatten()); else out.push(v); }); return out; };
  A.first = function () { return this[0]; };
  A.last = function () { return this[this.length - 1]; };
  A.toJSON = function () { return '[' + this.map(function (v) { return JSON.stringify(v); }).join(', ') + ']'; };
  S.toJSON = function () { return '"' + this + '"'; };
  S.strip = function () { return this.replace(/^\\s+/, '').replace(/\\s+$/, ''); };
  S.startsWith = function (p) { return this.lastIndexOf(p, 0) === 0; };
  S.endsWith = function (p) { var d = this.length - p.length; return d >= 0 && this.indexOf(p, d) === d; };
  Function.prototype.bind = function (self) { var f = this, early = [].slice.call(arguments, 1); return function () { return f.apply(self, early.concat([].slice.call(arguments))); }; };
  Array.from = function (v) { return v == null ? [] : typeof v === 'string' ? v.split('') : [].slice.call(v); };
  E.remove = function () { this.parentNode.removeChild(this); return this; };
  E.scrollTo = function () { return this; };
  E.visible = function () { return this.style.display !== 'none'; };
  E.show = function () { this.style.display = ''; return this; };
  E.hide = function () { this.style.display = 'none'; return this; };
  E.select = function (css) { return Array.from(this.querySelectorAll(css)); };
  // MooTools: more of the same, and a few names in the window.
  Object.prototype.extend = undefined;
  window.$ = function (id) { return typeof id === 'string' ? document.getElementById(id) : id; };
  window.$$ = function (css) { return Array.from(document.querySelectorAll(css)); };
  E.get = function (name) { return this.getAttribute(name); };
  E.set = function (name, v) { this.setAttribute(name, v); return this; };
  E.getChildren = function () { return Array.from(this.children); };
  E.destroy = E.dispose = function () { this.parentNode && this.parentNode.removeChild(this); return this; };`;

/** Every page runs its own code first, like a library in the head of a shop. */
async function visitAll(codes: Record<string, string>, only: string[] | undefined): Promise<[string, PageReport][]> {
  const names = Object.keys(codes);
  const sites = await Promise.all(
    names.map((name) => startSite({ '/': shop(CONTROLS, `<script>${codes[name]}</script>`) })),
  );
  try {
    const { pages } = await run({
      urls: sites.map((site) => site.url),
      ...(only ? { only } : {}),
      timeoutMs: 60_000,
      fakeInternet: fakeInternet(),
    });
    return pages.map((page, i) => [names[i] ?? '', page]);
  } finally {
    await Promise.all(sites.map((site) => site.close()));
  }
}

const verdicts = ({ visits }: PageReport): string[] =>
  visits.map((v) => `${v.id}: ${v.verdict}${v.verdict === 'got-in' ? '' : ` (${v.headline})`}`);

function assertGotIn(name: string, page: PageReport): void {
  assert.equal(page.normal.ok, true, `${name}: ${page.normal.problem}`);
  assert.deepEqual(
    page.normal.tried.map((control) => control.name),
    ['Opening hours', 'Show the menu'],
    name,
  );
  assert.deepEqual(
    verdicts(page),
    page.visits.map((v) => `${v.id}: got-in`),
    name,
  );
}

describe('a page that changes the language', { concurrency: 3 }, () => {
  it('is visited like any other when it runs on Prototype.js or MooTools', async () => {
    const [[name, page] = assert.fail()] = await visitAll({ libraries: LIBRARIES }, undefined);
    assert.equal(page.visits.length, 12);
    assertGotIn(name, page);
  });

  it('can stop the clock and the news about changes', async () => {
    const pages = await visitAll(
      {
        'performance.now': `performance.now = function () { return 42; };`,
        'Date.now': `Date.now = function () { return 42; };`,
        requestAnimationFrame: `window.requestAnimationFrame = function () { return 0; };`,
        MutationObserver: `window.MutationObserver = function () { this.observe = this.disconnect = this.takeRecords = function () {}; };`,
      },
      ['blocker'],
    );
    for (const [name, page] of pages) assertGotIn(name, page);
  });

  it('can take the name that the tool uses for itself, or freeze everything', async () => {
    const pages = await visitAll(
      {
        'its own name': `try { window.__12strangers = { hello: 'there' }; } catch {}
          try { Object.defineProperty(window, '__12strangers', { value: 1 }); } catch {}`,
        // An element with an id is a variable of the window, too.
        'an id': `document.addEventListener('DOMContentLoaded', () => { document.querySelector('main').id = '__12strangers'; });`,
        JSON: `JSON.stringify = function () { return 'replaced'; }; JSON.parse = function () { return {}; };`,
        frozen: `document.addEventListener('DOMContentLoaded', () => {
          for (const one of [Array.prototype, Object.prototype, Element.prototype, document, document.body])
            Object.freeze(one);
        });`,
      },
      ['blocker', 'assistant'],
    );
    for (const [name, page] of pages) assertGotIn(name, page);
  });

  it('is never blamed when it breaks so much that nobody can look at it', async () => {
    const pages = await visitAll(
      {
        map: `Array.prototype.map = function () { return ['replaced']; };`,
        filter: `Array.prototype.filter = function () { return []; };`,
        Set: `window.Set = function () { this.size = 0; };`,
        getBoundingClientRect: `Element.prototype.getBoundingClientRect = function () { return { x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; };`,
        getComputedStyle: `window.getComputedStyle = function () { return {}; };`,
      },
      ['blocker', 'assistant'],
    );
    for (const [name, page] of pages) {
      // Nobody "got in" either, because a page that nobody could read proves nothing.
      assert.equal(page.normal.ok, false, `${name}: ${verdicts(page)}`);
      assert.deepEqual(page.visits, [], name);
    }
  });
});
