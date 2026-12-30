import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { checkConfig, loadConfig, readHeaders } from '../../src/cli/config.ts';
import { UsageError } from '../../src/core/options.ts';
import { emptyFolder, SOMEBODY, sweep } from '../helpers/fakes.ts';

const ROOM = emptyFolder('cli-config');
after(() => sweep(ROOM));

let rooms = 0;
/** A project folder with these files in it. */
function projectWith(files: Record<string, string>): string {
  const folder = join(ROOM, String(rooms++));
  mkdirSync(folder, { recursive: true });
  for (const [name, content] of Object.entries(files)) writeFileSync(join(folder, name), content);
  return folder;
}
const complaintAbout = (content: unknown): string => {
  try {
    checkConfig(content, 'config.json');
  } catch (error) {
    assert.ok(error instanceof UsageError, String(error));
    return error.message;
  }
  return '(no complaint)';
};

describe('loadConfig', () => {
  it('does without a config file', async () => {
    assert.deepEqual(await loadConfig(projectWith({})), {});
  });

  it('reads all three kinds of files', async () => {
    const module = "export default { only: ['blocker'] };";
    for (const [name, content] of [
      ['12strangers.config.js', module],
      ['12strangers.config.mjs', module],
      ['12strangers.config.json', '{ "$schema": "https://a.example/schema.json", "only": ["blocker"] }'],
    ] as const)
      assert.deepEqual((await loadConfig(projectWith({ [name]: content }))).only, ['blocker'], name);
  });

  it('reads a JSON file that was saved with a byte order mark, as Windows tools like to do', async () => {
    const folder = projectWith({ '12strangers.config.json': '\uFEFF{ "only": ["blocker"] }' });
    assert.deepEqual((await loadConfig(folder)).only, ['blocker']);
  });

  it('never runs a config from outside the folder without being asked', async () => {
    const folder = projectWith({ '12strangers.config.mjs': 'throw new Error("this must not run");' });
    const inside = join(folder, 'packages', 'shop');
    mkdirSync(inside, { recursive: true });
    assert.deepEqual(await loadConfig(inside), {});
    await assert.rejects(loadConfig(inside, '../../12strangers.config.mjs'), /this must not run/);
  });

  it('uses the file it was given, and only that one', async () => {
    const folder = projectWith({ '12strangers.config.json': '{ "only": ["blocker"] }', 'other.json': '{ "wait": 1 }' });
    await assert.rejects(loadConfig(folder, 'other.json'), /"wait" is not a setting/);
    await assert.rejects(loadConfig(folder, 'nope.json'), (error: unknown) => {
      assert.ok(error instanceof UsageError);
      assert.match(error.message, /^There is no config file at .*nope\.json\.$/);
      return true;
    });
  });

  it('does not quote a broken JSON file, because there can be a password in it', async () => {
    for (const content of [
      '{"headers":{"k":Sup3rS3cretTok}}',
      '{"headers":{"k":"Sup3rS3cretTok}}',
      '{"a":1 Sup3rS3cretTok',
    ])
      await assert.rejects(loadConfig(projectWith({ '12strangers.config.json': content })), (error: unknown) => {
        assert.match(String(error), /is not valid JSON.*\. Look for a missing quotation mark/);
        assert.doesNotMatch(String(error), /Sup3/);
        return true;
      });
  });

  it('says which file is broken, and why', async () => {
    for (const [name, content, why] of [
      ['12strangers.config.json', '{ "only": ["blocker"], }', /JSON/],
      ['12strangers.config.mjs', 'export default {', /Unexpected/],
      ['12strangers.config.mjs', "import 'not-installed';", /not-installed/],
      ['12strangers.config.mjs', 'export const only = [];', /has to export an object/],
    ] as const)
      await assert.rejects(loadConfig(projectWith({ [name]: content })), (error: unknown) => {
        assert.ok(error instanceof UsageError, String(error));
        assert.ok(error.message.includes(name), error.message);
        assert.match(error.message, why);
        return true;
      });
  });
});

describe('checkConfig', () => {
  it('takes everything that it documents', () => {
    const config = {
      urls: ['http://localhost:3000'],
      only: ['blocker'],
      skip: ['tabber'],
      ignore: ['heavy-page'],
      strangers: [SOMEBODY],
      consent: 'decline',
      maxSteps: 0,
      waitFor: 'main',
      headers: { Authorization: 'env:TOKEN' },
      storageState: 'state.json',
      allowWrites: true,
      out: 'report',
      format: ['markdown', 'junit'],
      failOn: 'struggled',
      baseline: 'known.json',
      browser: 'msedge',
      parallel: 4,
      timeout: 60,
    };
    assert.deepEqual(checkConfig(config, 'config.json'), config);
    assert.deepEqual(checkConfig({}, 'config.json'), {});
  });

  it('notices a setting that does not exist', () => {
    assert.equal(complaintAbout({ onyl: ['a'] }), 'config.json: "onyl" is not a setting. Did you mean "only"?');
    assert.equal(complaintAbout({ failon: 'never' }), 'config.json: "failon" is not a setting. Did you mean "failOn"?');
    assert.equal(complaintAbout({ colour: 'red' }), 'config.json: "colour" is not a setting.');
    // Names that every object has.
    assert.match(complaintAbout(JSON.parse('{ "__proto__": { "only": ["a"] } }')), /"__proto__" is not a setting/);
    assert.match(complaintAbout({ constructor: 'a' }), /"constructor" is not a setting/);
  });

  it('notices a value of the wrong kind', () => {
    for (const [content, expected] of [
      [{ only: 'blocker' }, '"only" has to be a list of texts.'],
      [{ urls: [1] }, '"urls" has to be a list of texts.'],
      [{ maxSteps: '8' }, '"maxSteps" has to be a number.'],
      [{ timeout: -1 }, '"timeout" has to be'],
      [{ timeout: Number.NaN }, '"timeout" has to be'],
      [{ allowWrites: 'no' }, '"allowWrites" has to be true or false.'],
      [{ out: null }, '"out" has to be text.'],
      [{ headers: ['A: b'] }, '"headers" has to be an object with a text for every header.'],
      [{ headers: { A: 1 } }, '"headers" has to be an object with a text for every header.'],
      [{ strangers: [{ id: 'a' }] }, '"strangers" has to be a list of strangers made with defineStranger.'],
      [{ strangers: [null] }, '"strangers" has to be a list of strangers made with defineStranger.'],
      [{ consent: 'yes' }, '"consent" can be accept, decline, ignore, not "yes".'],
      [{ failOn: 'always' }, '"failOn" can be turned-away, struggled, never, not "always".'],
      [{ format: ['pdf'] }, '"format" can be html, json, markdown, junit, badge, text, agent, card, not "pdf".'],
    ] as const)
      assert.ok(complaintAbout(content).startsWith(`config.json: ${expected}`), complaintAbout(content));
    for (const content of [null, undefined, [], 'only', 1])
      assert.equal(complaintAbout(content), 'config.json has to export an object.');
  });

  it('has the same limits as the command line', () => {
    for (const content of [{ timeout: 5 }, { timeout: 601 }, { maxSteps: 51 }, { parallel: 0 }, { parallel: 500 }]) {
      const [name] = Object.keys(content);
      assert.match(
        complaintAbout(content),
        new RegExp(`^config\\.json: "${name}" has to be a number from \\d+ to \\d+\\.$`),
      );
    }
    for (const content of [{ timeout: 20 }, { timeout: 600 }, { maxSteps: 50 }, { parallel: 1 }, { parallel: 12 }])
      assert.equal(complaintAbout(content), '(no complaint)');
  });
});

describe('readHeaders', () => {
  const env = { TOKEN: 'Bearer abc', EMPTY: '', PASTED: 'abc\n', EVIL: 'a\r\nHost: evil.example' };
  const complaintOf = (...lines: string[]): string => {
    try {
      readHeaders(lines, {}, env);
    } catch (error) {
      assert.ok(error instanceof UsageError, String(error));
      return error.message;
    }
    return '(no complaint)';
  };

  it('reads names and values', () => {
    assert.deepEqual(readHeaders(['X-Team: bread', 'X-Time:12:30', 'x-empty:'], {}, env), {
      'x-team': 'bread',
      'x-time': '12:30',
      'x-empty': '',
    });
  });

  it('fetches secrets from the environment', () => {
    assert.deepEqual(readHeaders(['Authorization: env:TOKEN'], {}, env), { authorization: 'Bearer abc' });
    assert.deepEqual(readHeaders(['Authorization: env: TOKEN'], {}, env), { authorization: 'Bearer abc' });
    assert.deepEqual(readHeaders(['Authorization: Basic env:PASSWORD'], {}, { PASSWORD: 'dTpw' }), {
      authorization: 'Basic dTpw',
    });
    assert.deepEqual(readHeaders([], { Authorization: 'env:TOKEN' }, env), { authorization: 'Bearer abc' });
  });

  it('says which variable is missing, and never sends an empty secret', () => {
    for (const name of ['MISSING', 'EMPTY'])
      assert.equal(
        complaintOf(`Authorization: env:${name}`),
        `The header "Authorization" needs the environment variable ${name}, and it is not set.`,
      );
  });

  it('never shows the secret when something is wrong with it', () => {
    for (const name of ['PASTED', 'EVIL']) {
      const text = complaintOf(`Authorization: env:${name}`);
      assert.equal(text, 'The value of the header "Authorization" has a line break in it.');
    }
  });

  it('does not let a value add another header', () => {
    for (const line of ['X-A: b\r\nHost: evil.example', 'X-A: b\nc', 'X-A: b\0c'])
      assert.equal(complaintOf(line), 'The value of the header "X-A" has a line break in it.');
  });

  it('refuses names that are none', () => {
    for (const line of ['Bad Name: a', 'Bad\nName: a', 'Größe: a', 'a(b): c', ' : a'])
      assert.match(complaintOf(line), /is not a header name\.$/, line);
    for (const line of ['no colon', ': value', ''])
      assert.match(complaintOf(line), /^--header needs a name and a value/, line);
  });

  it('lets the command line win over the config file', () => {
    assert.deepEqual(readHeaders(['X-Team: cake'], { 'x-team': 'bread', 'x-other': 'jam' }, env), {
      'x-team': 'cake',
      'x-other': 'jam',
    });
  });
});
