import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { stripVTControlCharacters } from 'node:util';
import type { Io } from '../../src/cli/io.ts';
import { showProgress } from '../../src/cli/progress.ts';
import type { RunEvent } from '../../src/core/types.ts';
import { columns } from '../../src/report/text.ts';
import { findingOf, listenIn, SOMEBODY, visitReportOf } from '../helpers/fakes.ts';

/** Clears the screen, changes the window title, turns the text red and rings the bell. */
const EVIL = '\u001b[2J\u001b]0;pwned\u0007\u001b[31mred\u009b2J\r\nnew line\u202e';
/** Every sign that a terminal could obey, except for the end of a line. */
const orders = (text: string): string[] =>
  [...text].filter((sign) => sign !== '\n' && /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(sign));
const ESC = '\u001b[';
const strangers = [SOMEBODY, { ...SOMEBODY, id: 'other', name: `Other ${EVIL}` }];
const evilVisit = visitReportOf('somebody', 'turned-away', {
  name: `Some${EVIL}body`,
  headline: `They pressed "${EVIL}" and nothing happened.`,
  findings: [findingOf({ severity: 'blocker', title: EVIL })],
});

/** Everything that happens on one page. */
const dayAt = (url: string, target?: string): RunEvent[] => [
  { type: 'page-start', url, strangers, ...(target ? { target } : {}) },
  { type: 'normal-done', url, normal: { ok: true, status: 200, words: 120, tried: [] } },
  { type: 'visit-start', url, id: 'somebody' },
  { type: 'visit-done', url, visit: evilVisit },
  { type: 'visit-start', url, id: 'other' },
  { type: 'visit-done', url, visit: visitReportOf('other') },
];

/** Looks at the terminal while one page is visited. The clock moves on after every event. */
function watch(io: Partial<Io>, events: RunEvent[], tick: (ms: number) => void = () => undefined): string {
  const listener = listenIn(io);
  const progress = showProgress(listener);
  for (const event of events) {
    progress.onEvent(event);
    tick(130);
  }
  progress.stop();
  assert.equal(listener.said.out, '', 'progress must not end up in the results');
  return listener.said.err;
}

describe('progress in a build log', () => {
  it('writes one line for the page and one for every visitor', () => {
    const text = watch({}, dayAt('https://bakery.example/'));
    const lines = text.trimEnd().split('\n');
    assert.equal(lines.length, 4, text);
    assert.equal(lines[0], 'Visiting https://bakery.example/');
    // A build that says nothing for a minute looks as if it hangs.
    assert.match(lines[1] ?? '', /^ {4}You +120 words, 0 controls that work$/);
  });

  it('calls a folder by the name that was typed', () => {
    assert.match(watch({}, dayAt('http://127.0.0.1:51234/', './dist')), /^Visiting \.\/dist\n/);
  });

  it('never repeats what a page wants to tell the terminal', () => {
    const text = watch({ color: true }, dayAt(`https://bakery.example/${EVIL}`, `./${EVIL}`));
    assert.deepEqual(orders(text), []);
    assert.equal(text.trimEnd().split('\n').length, 4, text);
  });

  it('uses plain letters where there is nothing else', () => {
    assert.match(watch({ unicode: false }, dayAt('https://bakery.example/')), /^[\n\x20-\x7e]+$/);
  });
});

describe('progress in front of a person', () => {
  const live = { live: true, color: true, width: 80 };

  it('draws again and again, and cleans up after itself', (t) => {
    t.mock.timers.enable({ apis: ['setInterval'] });
    const text = watch(live, dayAt('https://bakery.example/'), (ms) => t.mock.timers.tick(ms));
    const drawings = text.split(`${ESC}0J`);
    assert.ok(drawings.length > 5, String(drawings.length));
    // Every drawing goes up exactly as far as the one before went down.
    for (const [index, drawing] of drawings.slice(0, -1).entries()) {
      const at = drawing.lastIndexOf(ESC);
      const up = drawing.slice(at + ESC.length);
      const down = drawing.slice(0, at).split('\n').length - 1;
      assert.equal(up, `${down}A`, `drawing ${index}`);
    }
    assert.equal(drawings.at(-1), '', 'nothing stays on the screen');
  });

  it('stops drawing when it is told to', (t) => {
    t.mock.timers.enable({ apis: ['setInterval'] });
    const listener = listenIn(live);
    const progress = showProgress(listener);
    for (const event of dayAt('https://bakery.example/').slice(0, 2)) progress.onEvent(event);
    t.mock.timers.tick(130);
    progress.stop();
    const before = listener.said.err;
    t.mock.timers.tick(5000);
    progress.stop();
    assert.equal(listener.said.err, before);
  });

  it('never repeats what a page wants to tell the terminal', (t) => {
    t.mock.timers.enable({ apis: ['setInterval'] });
    const events = dayAt(`https://bakery.example/${EVIL}`, `./${EVIL}`);
    // It counts its own words, so somebody could make it answer something else.
    const words = EVIL as unknown as number;
    events[1] = { type: 'normal-done', url: '', normal: { ok: true, status: 200, words, tried: [] } };
    const text = watch(live, events, (ms) => t.mock.timers.tick(ms));
    // Colors and the way up are our own.
    const [first = '', ...rest] = text.split(ESC);
    assert.deepEqual(orders(first), []);
    for (const piece of rest) {
      assert.match(piece, /^(\d+A|0J|\d+(;\d+)*m)/);
      assert.deepEqual(orders(piece), []);
    }
  });

  it('fits into the window, whatever things are called', (t) => {
    t.mock.timers.enable({ apis: ['setInterval'] });
    const long = 'https://bakery.example/a-very-long-address/that-goes-on-and-on/until-nobody-knows/what-it-was-about';
    const names = strangers.map((who) => ({ ...who, name: '李娜的面包店和咖啡馆欢迎您的光临' }));
    const [start, ...rest] = dayAt(long);
    assert.ok(start?.type === 'page-start');
    const text = watch({ ...live, width: 40 }, [{ ...start, strangers: names }, ...rest], (ms) =>
      t.mock.timers.tick(ms),
    );
    for (const line of stripVTControlCharacters(text).split('\n')) assert.ok(columns(line) <= 40, line);
  });
});
