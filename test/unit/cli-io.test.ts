import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { bold, terminal } from '../../src/cli/io.ts';

const env = { ...process.env };
const platform = Object.getOwnPropertyDescriptor(process, 'platform');
const screens = [process.stdout, process.stderr] as const;
const before = screens.map((screen) => ({
  isTTY: Object.getOwnPropertyDescriptor(screen, 'isTTY'),
  columns: Object.getOwnPropertyDescriptor(screen, 'columns'),
}));

afterEach(() => {
  process.env = { ...env };
  if (platform) Object.defineProperty(process, 'platform', platform);
  for (const [index, screen] of screens.entries())
    for (const name of ['isTTY', 'columns'] as const) {
      const old = before[index]?.[name];
      if (old) Object.defineProperty(screen, name, old);
      else Reflect.deleteProperty(screen, name);
    }
});

interface Place {
  tty?: boolean;
  columns?: number;
  on?: NodeJS.Platform;
  env?: Record<string, string>;
}

/** What the tool thinks of a terminal like this one. */
function seen({ tty = true, columns = 120, on = 'linux', env: vars = {} }: Place = {}) {
  process.env = { ...vars };
  Object.defineProperty(process, 'platform', { value: on, configurable: true });
  for (const screen of screens) {
    Object.defineProperty(screen, 'isTTY', { value: tty, configurable: true, writable: true });
    Object.defineProperty(screen, 'columns', { value: columns, configurable: true, writable: true });
  }
  const { color, live, unicode, width } = terminal();
  return { color, live, unicode, width };
}

describe('terminal', () => {
  it('uses color for people, not for files and pipes', () => {
    assert.equal(seen().color, true);
    assert.equal(seen({ tty: false }).color, false);
  });

  it('respects what people say about color', () => {
    assert.equal(seen({ env: { NO_COLOR: '1' } }).color, false);
    // The standard says that an empty value does not count: https://no-color.org
    assert.equal(seen({ env: { NO_COLOR: '' } }).color, true);
    assert.equal(seen({ env: { TERM: 'dumb' } }).color, false);
    assert.equal(seen({ tty: false, env: { FORCE_COLOR: '1' } }).color, true);
    assert.equal(seen({ tty: false, env: { FORCE_COLOR: '' } }).color, true);
    for (const FORCE_COLOR of ['0', 'false']) {
      assert.equal(seen({ env: { FORCE_COLOR } }).color, false, `FORCE_COLOR=${FORCE_COLOR}`);
      assert.equal(seen({ tty: false, env: { FORCE_COLOR } }).color, false);
    }
  });

  it('only moves when somebody is watching', () => {
    assert.equal(seen().live, true);
    assert.equal(seen({ tty: false }).live, false);
    assert.equal(seen({ env: { CI: 'true' } }).live, false);
    assert.equal(seen({ env: { TERM: 'dumb' } }).live, false);
  });

  it('knows terminals that only show boxes instead of symbols', () => {
    assert.equal(seen({ on: 'win32' }).unicode, false);
    for (const vars of [{ WT_SESSION: 'a' }, { TERM_PROGRAM: 'vscode' }, { CI: '1' }, { TERM: 'xterm-256color' }])
      assert.equal(seen({ on: 'win32', env: vars as Record<string, string> }).unicode, true, JSON.stringify(vars));
    assert.equal(seen({ on: 'darwin' }).unicode, true);
    assert.equal(seen({ on: 'linux', env: { TERM: 'linux' } }).unicode, false);
  });

  it('writes lines of a readable length', () => {
    assert.deepEqual(
      [20, 80, 400].map((columns) => seen({ columns }).width),
      [40, 80, 100],
    );
  });
});

describe('paint', () => {
  it('leaves the text alone without color', () => {
    assert.equal(bold({ color: false }, 'bread'), 'bread');
    assert.equal(bold({ color: true }, 'bread'), '\u001b[1mbread\u001b[0m');
  });
});
