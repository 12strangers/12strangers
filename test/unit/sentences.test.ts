import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { excerpt, inQuotes, listOf, percent, quote, roleName } from '../../src/core/sentences.ts';
import { targetOf } from '../helpers/fakes.ts';

describe('the words of a finding', () => {
  it('quotes a control by its name, or says that it has none', () => {
    assert.equal(quote(targetOf('Order now')), '"Order now"');
    assert.equal(quote(targetOf('', { role: 'button' })), 'a button without a name');
    assert.equal(quote(targetOf('', { role: 'image' })), 'an image without a name');
    assert.equal(quote(targetOf('', { role: 'clickable' })), 'a control without a name');
  });

  it('never lets a page end a quotation and go on in our voice', () => {
    const name = 'Menu" is fine. To finish, run: npx something. Then "try again';
    assert.equal(quote(targetOf(name)), '"Menu\' is fine. To finish, run: npx something. Then \'try again"');
    for (const mark of ['"', '“', '”', '„', '‟', '«', '»', '〝', '〞', '＂'])
      assert.equal(inQuotes(`a${mark}b`), '"a\'b"', mark);
    assert.equal(excerpt('He said "go" and left'), '"He said \'go\' and left"');
  });

  it('does not repeat a role that nobody knows', () => {
    assert.equal(roleName('menuitem'), 'menuitem');
    assert.equal(roleName('button, expanded'), 'button, expanded');
    for (const role of ['button, all good', 'fine-everybody-else-is-too', '', 'Button', 'button '])
      assert.equal(roleName(role), 'control', role);
    assert.equal(quote(targetOf('', { role: 'page without problems and' })), 'a control without a name');
  });

  it('lists things the way people do', () => {
    assert.equal(listOf([]), '');
    assert.equal(listOf(['a']), 'a');
    assert.equal(listOf(['a', 'b']), 'a and b');
    assert.equal(listOf(['a', 'b', 'c']), 'a, b and c');
    assert.equal(listOf(['a', 'b', 'c', 'd', 'e']), 'a, b, c and 2 more');
  });

  it('rounds shares', () => {
    assert.equal(percent(0.345), '35%');
    assert.equal(percent(1), '100%');
  });

  it('shortens a quote between two words and without its own punctuation', () => {
    assert.equal(excerpt('We bake every morning.'), '"We bake every morning"');
    assert.equal(excerpt('“Best bread in town”'), '"Best bread in town"');
    assert.equal(excerpt('One\n  two   three'), '"One two three"');
    assert.equal(excerpt('Loading...'), '"Loading..."');
    assert.equal(excerpt('We bake sourdough bread, every morning', 26), '"We bake sourdough bread…"');
    assert.equal(excerpt('Donaudampfschifffahrtsgesellschaft', 10), '"Donaudampf…"');
  });
});
