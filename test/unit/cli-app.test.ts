import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { app } from '../../src/cli/app.ts';
import { doctorCommand } from '../../src/cli/doctor.ts';
import { parse } from '../../src/cli/options.ts';
import { defineConfig, defineStranger, STRANGERS, VERSION } from '../../src/index.ts';
import { emptyFolder, listenIn, SOMEBODY, sweep } from '../helpers/fakes.ts';

const HOME = process.cwd();
const ROOM = emptyFolder('cli-app');
after(() => sweep(ROOM));

/** Runs a command that needs neither a browser nor a folder. */
async function type(...argv: string[]) {
  const io = listenIn();
  const code = await app(argv, io);
  return { code, ...io.said };
}

let rooms = 0;
/** The same in a new folder with this config file, or without one. */
async function typeAt(config: object | string | undefined, ...argv: string[]) {
  const folder = join(ROOM, String(rooms++));
  mkdirSync(folder);
  if (config)
    writeFileSync(
      join(folder, '12strangers.config.json'),
      typeof config === 'string' ? config : JSON.stringify(config),
    );
  process.chdir(folder);
  try {
    const result = await type(...argv);
    assert.ok(!existsSync('12strangers-report'), 'nobody was sent, so there is no report');
    return result;
  } finally {
    process.chdir(HOME);
  }
}

describe('12strangers', () => {
  it('shows the help when nothing is asked', async () => {
    for (const argv of [[], ['help'], ['--help'], ['https://bakery.example', '-h']]) {
      const { code, out, err } = await typeAt(undefined, ...argv);
      assert.deepEqual([code, err], [0, ''], argv.join(' '));
      assert.match(out, /^12 Strangers/);
    }
  });

  it('goes where the config file says when nothing is typed', async () => {
    const lost = 'Oops. There is no folder called "dist" here. If it is an address, put http:// in front.\n';
    assert.deepEqual(await typeAt({ urls: ['dist'] }), { code: 2, out: '', err: lost });
    for (const config of [{ urls: [] }, { only: ['blocker'] }, {}]) {
      const { code, out, err } = await typeAt(config);
      assert.deepEqual([code, err], [0, ''], JSON.stringify(config));
      assert.match(out, /^12 Strangers/);
    }
  });

  it('does not hide a broken config file behind the help', async () => {
    for (const config of ['{ "urls": [', { url: ['https://bakery.example'] }]) {
      const { code, out, err } = await typeAt(config);
      assert.deepEqual([code, out], [2, '']);
      assert.match(err, /^Oops\. .*12strangers\.config\.json/);
    }
  });

  it('visits a folder with the name of a command after two dashes', async () => {
    const { code, err } = await typeAt(undefined, '--', 'demo');
    assert.equal(code, 2);
    assert.match(err, /^Oops\. There is no folder called "demo" here\./);
  });

  it('has a code of its own for a server that never came up', async () => {
    assert.deepEqual(await type('http://127.0.0.1:1/', '--wait', '1', '--quiet'), {
      code: 3,
      out: '',
      err: 'Nobody is there. I waited 1 second, and http://127.0.0.1:1/ did not answer.\n',
    });
  });

  it('says its version and nothing else, so that scripts can read it', async () => {
    assert.deepEqual(await type('--version'), { code: 0, out: `${VERSION}\n`, err: '' });
  });

  it('introduces the strangers and explains the rules', async () => {
    assert.match((await type('list')).out, /The Blocker/);
    assert.match((await type('explain', 'dead-control')).out, /How to fix it/);
  });

  it('answers a mistake with one sentence and code 2', async () => {
    for (const [argv, expected] of [
      [['--onyl', 'blocker'], 'Oops. There is no option --onyl. Did you mean --only?\n'],
      [['explain', 'dead-contorl'], 'Oops. There is no rule called "dead-contorl". Did you mean "dead-control"?\n'],
      [['ftp://bakery.example'], 'Oops. Only http and https addresses can be visited, not "ftp:".\n'],
    ] as const)
      assert.deepEqual(await type(...argv), { code: 2, out: '', err: expected });
  });
});

describe('strangers from the config file', () => {
  const rule = {
    id: 'no-opening-hours',
    severity: 'friction',
    title: 'Nobody says when you open',
    means: 'They stand in front of a closed door.',
    fix: 'Write the opening hours on the first page.',
  };
  const early = {
    id: 'early-bird',
    name: 'The Early Bird',
    line: 'Comes before the shop opens.',
    welcome: 'Found the opening hours.',
    rules: [rule, { ...rule, id: 'says-nothing-about-allergens', title: 'Allergens are missing' }],
  };
  const silent = { ...early, id: 'silent-guest', name: 'The Silent Guest', rules: undefined };
  const config = { strangers: [early, silent] };

  it('are introduced after the twelve', async () => {
    const { code, out, err } = await typeAt(config, 'list');
    assert.deepEqual([code, err], [0, '']);
    assert.match(out, / 1\. The Translator[\s\S]*12\. The Real Name/);
    assert.match(out, /13\. The Early Bird {2}early-bird\n +Comes before the shop opens\.\n/);
    assert.match(out, /14\. The Silent Guest {2}silent-guest\n/);
    assert.equal(out.startsWith((await typeAt(undefined, 'list')).out.split('\n\n  Send one')[0] ?? '?'), true);
  });

  it('have rules that are explained like all others', async () => {
    const all = (await typeAt(config, 'explain')).out;
    assert.match(all, /\n {2}The Early Bird\n {4}no-opening-hours +Nobody says when you open\n/);
    // An id may be longer than all of ours.
    assert.match(all, /\n {4}says-nothing-about-allergens +Allergens are missing\n/);
    assert.doesNotMatch(all, /The Silent Guest/);
    const { code, out } = await typeAt(config, 'explain', 'no-opening-hours');
    assert.equal(code, 0);
    for (const part of [rule.title, 'makes people struggle', 'reported by The Early Bird', rule.means, rule.fix])
      assert.ok(out.includes(part), part);
  });

  it('are part of a suggestion after a typo', async () => {
    const { code, err } = await typeAt(config, 'explain', 'no-openin-hours');
    assert.deepEqual(
      [code, err],
      [2, 'Oops. There is no rule called "no-openin-hours". Did you mean "no-opening-hours"?\n'],
    );
    assert.equal((await typeAt(undefined, 'explain', 'no-opening-hours')).code, 2);
  });

  it('can come from a file with another name', async () => {
    writeFileSync(join(ROOM, 'guests.json'), JSON.stringify(config));
    assert.match((await typeAt(undefined, 'list', '--config', '../guests.json')).out, /13\. The Early Bird/);
    assert.match((await typeAt(undefined, 'list', '--config', 'nope.json')).err, /^Oops\. There is no config file at/);
  });
});

describe('doctor', () => {
  it('says what is missing and does not call the machine healthy', async () => {
    const io = listenIn();
    const code = await doctorCommand(parse(['doctor', '--browser', '/nope/chrome']), io);
    assert.equal(code, 3);
    assert.match(io.said.out, /✓ 12strangers +\d+\.\d+\.\d+/);
    assert.match(io.said.out, /✗ Browser +.*nope/);
    assert.match(io.said.out, /Fix the line above/);
    assert.doesNotMatch(io.said.out, /Everything is ready/);
  });

  it('writes plain letters where there is nothing else', async () => {
    const io = listenIn({ unicode: false });
    await doctorCommand(parse(['doctor', '--browser', '/nope/chrome']), io);
    assert.match(io.said.out, /ok 12strangers[\s\S]*no Browser/);
    assert.doesNotMatch(io.said.out, /[✓✗]/);
  });
});

describe('the package', () => {
  it('has one version', () => {
    const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
    assert.equal(VERSION, version);
  });

  it('checks the id of a stranger, because it becomes part of file names', () => {
    assert.equal(defineStranger(SOMEBODY), SOMEBODY);
    for (const who of STRANGERS) assert.equal(defineStranger(who), who);
    for (const id of ['', 'The Baker', '../evil', 'a/b', '1st', 'a'.repeat(60), 'bäcker'])
      assert.throws(() => defineStranger({ ...SOMEBODY, id }), TypeError, id);
  });

  it('hands a config back as it is', () => {
    const config = { only: ['blocker'] };
    assert.equal(defineConfig(config), config);
  });
});
