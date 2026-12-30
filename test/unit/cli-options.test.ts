import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { choiceFrom, GROUPS, numberFrom, parse } from '../../src/cli/options.ts';
import { closest } from '../../src/core/closest.ts';
import { UsageError } from '../../src/core/options.ts';

const complaint = (...argv: string[]): string => {
  try {
    parse(argv);
  } catch (error) {
    assert.ok(error instanceof UsageError, String(error));
    return error.message;
  }
  return '(no complaint)';
};

describe('parse', () => {
  it('visits an address unless the first word is a command', () => {
    assert.deepEqual(
      [parse(['https://a.example']).command, parse(['https://a.example']).args],
      ['visit', ['https://a.example']],
    );
    assert.deepEqual(
      [parse(['explain', 'dead-control']).command, parse(['explain', 'dead-control']).args],
      ['explain', ['dead-control']],
    );
    for (const command of ['demo', 'list', 'init', 'doctor', 'help']) assert.equal(parse([command]).command, command);
    // A folder with the name of a command can still be reached.
    assert.deepEqual([parse(['./demo']).command, parse(['./demo']).args], ['visit', ['./demo']]);
    assert.equal(parse(['./dist', 'demo']).command, 'visit');
  });

  it('never takes what stands after two dashes for a command', () => {
    for (const [argv, command, args] of [
      [['--', 'demo'], 'visit', ['demo']],
      [['--json', '--', 'list'], 'visit', ['list']],
      [['--only', 'blocker', '--', 'help'], 'visit', ['help']],
      [['--', '--help'], 'visit', ['--help']],
      [['demo', '--'], 'demo', []],
      [['explain', '--', 'dead-control'], 'explain', ['dead-control']],
      [['--fixed', 'demo'], 'demo', []],
    ] as const) {
      const parsed = parse([...argv]);
      assert.deepEqual([parsed.command, parsed.args], [command, args], argv.join(' '));
    }
  });

  it('says so when a command is given a word too many', () => {
    for (const [argv, said] of [
      [['demo', 'http://a.example'], '"demo" stands alone, so I do not know what to do with "http://a.example".'],
      [['doctor', '--headed', 'now'], '"doctor" stands alone, so I do not know what to do with "now".'],
      [['explain', 'a', 'b'], 'I can explain one rule at a time, so I do not know what to do with "b".'],
    ] as const)
      assert.throws(() => parse([...argv]), new UsageError(said), argv.join(' '));
    for (const argv of [
      ['help', 'demo'],
      ['demo', 'x', '--help'],
      ['list', 'x', '--version'],
    ])
      assert.doesNotThrow(() => parse(argv), argv.join(' '));
  });

  it('shows the help wherever somebody asks for it', () => {
    for (const argv of [['--help'], ['-h'], ['https://a.example', '--help'], ['explain', 'blank-page', '-h']])
      assert.equal(parse(argv).command, 'help', argv.join(' '));
    assert.equal(parse(['-v']).command, 'version');
    assert.equal(parse(['https://a.example', '--version']).command, 'version');
  });

  it('reads values, lists and switches', () => {
    const parsed = parse([
      'a.example',
      '--only',
      'blocker, tabber',
      '--only=listener,',
      '-o',
      'out',
      '--json',
      '--wait=5',
    ]);
    assert.deepEqual(parsed.lists.get('only'), ['blocker', 'tabber', 'listener']);
    assert.equal(parsed.text.get('out'), 'out');
    assert.equal(parsed.text.get('wait'), '5');
    assert.deepEqual([...parsed.flags], ['json']);
  });

  it('reads a list whose commas became spaces on the way', () => {
    // In PowerShell a,b is an array, and an installed command gets it as "a b".
    assert.deepEqual(parse(['a.example', '--only', 'blocker tabber']).lists.get('only'), ['blocker', 'tabber']);
    assert.deepEqual(parse(['a.example', '--format', ' junit,  markdown ']).lists.get('format'), ['junit', 'markdown']);
  });

  it('leaves the commas in a header alone', () => {
    const parsed = parse(['a.example', '--header', 'Accept: text/html, */*', '--header', 'X-Team: bread']);
    assert.deepEqual(parsed.lists.get('header'), ['Accept: text/html, */*', 'X-Team: bread']);
  });

  it('takes everything after two dashes as an address', () => {
    assert.deepEqual(parse(['--json', '--', '--only']).args, ['--only']);
  });

  it('suggests the option that was probably meant', () => {
    for (const [typo, meant] of [
      ['--onyl', 'only'],
      ['--ony', 'only'],
      ['--jsno', 'json'],
      ['--skpi', 'skip'],
      ['--ignroe', 'ignore'],
      ['--fail-no', 'fail-on'],
      ['--failon', 'fail-on'],
      ['--maxsteps', 'max-steps'],
      ['--time-out', 'timeout'],
      ['--update-basline', 'update-baseline'],
    ] as const)
      assert.equal(complaint(typo), `There is no option ${typo}. Did you mean --${meant}?`);
  });

  it('does not guess wildly', () => {
    assert.equal(complaint('--colour'), 'There is no option --colour.');
    // The opposite is not a typo.
    assert.equal(complaint('--headless'), 'There is no option --headless.');
    assert.equal(complaint('--x'), 'There is no option --x.');
    assert.match(complaint('-x'), /^There is no option -x\./);
  });

  it('says in one sentence what is missing', () => {
    assert.equal(complaint('--only'), '--only needs a value.');
    assert.equal(complaint('a.example', '--out'), '--out needs a value.');
    for (const argv of [['--only', '--json'], ['--max-steps', '-1'], ['--json=yes']]) {
      const text = complaint(...argv);
      assert.match(text, /^--[\w-]+ (needs|does not take) a value\b.*\.$/, text);
      assert.doesNotMatch(text, /\n|Did you forget|XYZ/, text);
    }
  });
});

describe('numberFrom', () => {
  const read = (raw: string) => numberFrom(parse([`--timeout=${raw}`]), 'timeout', 20, 600);

  it('takes numbers in the range and nothing else', () => {
    assert.equal(numberFrom(parse([]), 'timeout', 20, 600), undefined);
    assert.deepEqual(['20', '600', '90.5', ' 90 '].map(read), [20, 600, 90.5, 90]);
    for (const raw of ['19', '601', '-20', 'ninety', '90s', '', ' ', 'NaN', 'Infinity'])
      assert.throws(() => read(raw), new UsageError(`--timeout needs a number from 20 to 600, not "${raw}".`));
  });
});

describe('choiceFrom', () => {
  it('takes one of the choices and names them all otherwise', () => {
    const read = (raw: string) => choiceFrom(parse(['--consent', raw]), 'consent', ['accept', 'decline', 'ignore']);
    assert.equal(read('decline'), 'decline');
    assert.equal(choiceFrom(parse([]), 'consent', ['accept']), undefined);
    assert.throws(() => read('yes'), new UsageError('--consent can be accept, decline, ignore, not "yes".'));
    assert.throws(() => read('toString'), UsageError);
  });
});

describe('closest', () => {
  it('finds a typo, but does not turn one word into another', () => {
    const known = ['blocker', 'tabber', 'listener', 'night-owl'];
    assert.equal(closest('bloker', known), 'blocker');
    assert.equal(closest('nightowl', known), 'night-owl');
    assert.equal(closest('lsitener', known), 'listener');
    assert.equal(closest('someone', known), undefined);
    assert.equal(closest('', known), undefined);
    assert.equal(closest('blocker', []), undefined);
  });
});

describe('the table of options', () => {
  it('has every option once, with a sentence about it', () => {
    const all = GROUPS.flatMap((group) => group.options);
    const names = all.map((option) => option.name);
    assert.deepEqual(names, [...new Set(names)]);
    for (const { name, help } of all) {
      assert.match(name, /^[a-z]+(-[a-z]+)*$/);
      assert.match(help, /^[A-Z\d]|^chrome/, name);
      assert.doesNotMatch(help, /[!\u2014]|\.$/, name);
    }
  });
});
