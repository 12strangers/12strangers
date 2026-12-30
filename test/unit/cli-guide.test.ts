import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { stripVTControlCharacters } from 'node:util';
import { allRules, explainText, helpText, listText } from '../../src/cli/guide.ts';
import { COMMANDS, GROUPS } from '../../src/cli/options.ts';
import { UsageError } from '../../src/core/options.ts';
import { columns } from '../../src/report/text.ts';
import { STRANGERS } from '../../src/strangers/index.ts';
import { listenIn } from '../helpers/fakes.ts';

const io = listenIn();
const tooWide = (text: string, width: number): string[] => text.split('\n').filter((line) => columns(line) > width);

describe('help', () => {
  it('names every command and every option', () => {
    const text = helpText(io);
    for (const { usage } of COMMANDS) assert.ok(text.includes(`12strangers ${usage}`), usage);
    for (const { name } of GROUPS.flatMap((group) => group.options)) assert.ok(text.includes(`  --${name}`), name);
  });

  it('explains the exit codes', () => {
    const codes = helpText(io).split('Exit codes')[1] ?? '';
    for (const word of ['0', '1', '2', '3', 'turned away', 'could not be tested'])
      assert.ok(codes.includes(word), word);
  });

  it('fits into the window', () => {
    for (const width of [80, 100]) assert.deepEqual(tooWide(helpText({ ...io, width }), width), []);
  });

  it('is the same text with and without color', () => {
    for (const text of [helpText, listText, (on: typeof io) => explainText('frozen-text', on)])
      assert.equal(stripVTControlCharacters(text({ ...io, color: true })), text(io));
    assert.equal(stripVTControlCharacters(helpText(io)), helpText(io));
  });
});

describe('list', () => {
  it('introduces everybody, in the order of the report', () => {
    const text = listText(io);
    const places = STRANGERS.map((who) => text.indexOf(`${who.name}  ${who.id}`));
    assert.ok(places.every((place) => place > 0));
    assert.deepEqual(
      places,
      places.toSorted((a, b) => a - b),
    );
    assert.deepEqual(tooWide(listText(io), 80), []);
  });
});

describe('explain', () => {
  it('explains every rule', () => {
    for (const { rule, who } of allRules()) {
      const text = explainText(rule.id, io).replace(/\s+/g, ' ');
      for (const part of [rule.title, rule.means, rule.fix, who ? `reported by ${who.name}` : 'any stranger'])
        assert.ok(text.includes(part.replace(/\s+/g, ' ')), `${rule.id}: ${part}`);
      for (const { url } of rule.refs ?? []) assert.ok(text.includes(url), url);
    }
  });

  it('shows the code before and after', () => {
    const { rule } = allRules().find(({ rule: { example } }) => example) ?? {};
    assert.ok(rule?.example, 'at least one rule has an example');
    const text = explainText(rule.id, io);
    for (const code of [rule.example.before, rule.example.after])
      for (const line of code.split('\n')) assert.ok(text.includes(line), line);
  });

  it('shows all of them when nobody says which', () => {
    const text = explainText(undefined, io);
    for (const { rule } of allRules()) assert.match(text, new RegExp(`^ {4}${rule.id} +\\S`, 'm'));
    assert.deepEqual(tooWide(text, 80), []);
  });

  it('helps with a typo', () => {
    for (const [typo, meant] of [
      ['frozen-txt', 'frozen-text'],
      ['dead-contorl', 'dead-control'],
      ['blankpage', 'blank-page'],
    ] as const)
      assert.throws(
        () => explainText(typo, io),
        new UsageError(`There is no rule called "${typo}". Did you mean "${meant}"?`),
      );
    assert.throws(
      () => explainText('croissant', io),
      new UsageError('There is no rule called "croissant". Run "12strangers explain" to see them all.'),
    );
    assert.throws(() => explainText('toString', io), UsageError);
  });
});
