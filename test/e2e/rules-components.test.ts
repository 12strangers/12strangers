/**
 * Components keep their insides to themselves: a button lives in a shadow root, and its
 * label comes through a slot from the page. People see one button. So must everybody else.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { page, type Route, visit } from '../helpers/site.ts';

/** A small library with a button, a card and a row that only a mouse can press. */
const LIBRARY = `<script>
  const define = (name, html, start = () => {}) => customElements.define(name, class extends HTMLElement {
    connectedCallback() {
      this.attachShadow({ mode: 'open' }).innerHTML = '<style>:focus-visible { outline: 3px solid #06c } .row { cursor: pointer }</style>' + html;
      start(this.shadowRoot, this);
    }
  });
  define('my-button', '<button type="button"><slot></slot></button>');
  define('my-card', '<h2><slot name="title"></slot></h2><slot></slot><button type="button"><slot name="action">Details</slot></button><p hidden><slot name="more"></slot></p>',
    (root) => { root.querySelector('button').onclick = () => { root.querySelector('p').hidden = false; }; });
  define('my-row', '<div class="row"><slot></slot></div>');
</script>`;

const shop = (content: string): Record<string, Route> => ({
  '/': page(
    `<main><h1>The corner bakery</h1>
<p>We bake every morning, by hand, with good flour, water, salt and a lot of patience. The shop opens at seven and closes when the shelves are empty.</p>
${content}
<p id="log">Nobody has asked for anything.</p></main>${LIBRARY}`,
    { title: 'Corner bakery' },
  ),
  '*': 'ok',
});
const says = (text: string): string => `onclick="log.textContent = '${text}'"`;

describe('components', { concurrency: 2 }, () => {
  it('are called what stands in their slots, and everybody can use them', async () => {
    const { page: seen, summary } = await visit(
      ['tabber', 'listener', 'blocker', 'translator'],
      shop(`<my-button ${says('We open at seven.')}>Opening hours</my-button>
<my-card><span slot="title">Rye bread</span>Dark, dense and good for a week.<b slot="action">What is in it?</b><span slot="more">Rye flour, water, salt and time.</span></my-card>
<my-card><span slot="title">Plum cake</span>Only in September.<span slot="more">Plums from the garden of our neighbor.</span></my-card>`),
    );
    assert.deepEqual(
      seen.normal.tried.map((control) => control.name),
      ['Opening hours', 'What is in it?', 'Details'],
      summary,
    );
    const unhappy = seen.visits.filter(({ verdict }) => verdict !== 'got-in').map(({ id }) => id);
    assert.deepEqual(unhappy, [], summary);
  });

  it('are left alone when what stands in the slot is dangerous', async () => {
    const danger = `onclick="fetch('/danger')"`;
    const {
      page: seen,
      requests,
      summary,
    } = await visit(
      ['tabber', 'blocker'],
      shop(`<my-button ${says('We open at seven.')}>Opening hours</my-button>
<my-button ${danger}>Delete account</my-button> <my-button ${danger}><span>Log <b>out</b></span></my-button>`),
    );
    assert.deepEqual(
      seen.normal.tried.map((control) => control.name),
      ['Opening hours'],
      summary,
    );
    assert.equal(requests.filter((request) => request.path === '/danger').length, 0, summary);
  });

  it('are reported by name when a keyboard cannot reach them', async () => {
    const { finding } = await visit(
      ['tabber'],
      shop(`<my-button ${says('We open at seven.')}>Opening hours</my-button>
<my-row ${says('Rye bread is ready at noon.')}>When is the rye bread ready?</my-row>`),
    );
    const { targets, title } = finding('tabber', 'unreachable-control');
    assert.deepEqual(
      targets.map((target) => target.name),
      ['When is the rye bread ready?'],
      title,
    );
  });
});
