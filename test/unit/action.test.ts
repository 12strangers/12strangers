import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { emptyFolder, sweep } from '../helpers/fakes.ts';

const SCRIPT = fileURLToPath(new URL('../../scripts/action.sh', import.meta.url));
const ROOM = emptyFolder('action');
after(() => sweep(ROOM));

/** On Windows, `bash` can be the one of a Linux subsystem, which does not know our paths. */
const shell = spawnSync('bash', ['-c', 'echo "$OSTYPE"'], { encoding: 'utf8' }).stdout ?? '';
const skip = shell === '' || (process.platform === 'win32' && !/msys|cygwin/.test(shell)) ? 'there is no bash' : false;

// The action runs the program next to the script. This one writes down how it was called.
mkdirSync(join(ROOM, 'action/src/cli'), { recursive: true });
writeFileSync(join(ROOM, 'action/package.json'), '{"type":"module"}');
writeFileSync(
  join(ROOM, 'action/src/cli/main.ts'),
  `import { mkdirSync, writeFileSync } from 'node:fs';
writeFileSync('called.json', JSON.stringify(process.argv.slice(2)));
const { FAKE_CODE = '0', FAKE_SUMMARY, FAKE_REPORT = 'yes', INPUT_OUT = '12strangers-report' } = process.env;
if (FAKE_SUMMARY) {
  mkdirSync(INPUT_OUT, { recursive: true });
  writeFileSync(INPUT_OUT + '/summary.md', FAKE_SUMMARY);
}
if (FAKE_REPORT === 'yes')
  try {
    mkdirSync(INPUT_OUT, { recursive: true });
    writeFileSync(INPUT_OUT + '/report.json', '{}');
  } catch {
    // Windows has no folders with a line break in their name.
  }
process.exit(Number(FAKE_CODE));
`,
);

let jobs = 0;
/** One step of a workflow, in its own folder. */
function step(env: Record<string, string>, prepare: (folder: string) => void = () => undefined) {
  const folder = join(ROOM, `job-${jobs++}`);
  mkdirSync(folder);
  for (const file of ['output', 'summary']) writeFileSync(join(folder, file), '');
  prepare(folder);
  const { status, stdout } = spawnSync('bash', [SCRIPT.replaceAll('\\', '/')], {
    cwd: folder,
    encoding: 'utf8',
    env: {
      ...process.env,
      ACTION_PATH: join(ROOM, 'action').replaceAll('\\', '/'),
      GITHUB_OUTPUT: 'output',
      GITHUB_STEP_SUMMARY: 'summary',
      ...env,
    },
  });
  const read = (file: string): string => readFileSync(join(folder, file), 'utf8');
  return {
    status,
    stdout,
    output: read('output'),
    summary: read('summary'),
    called: () => JSON.parse(read('called.json')),
  };
}

describe('the GitHub action', { skip }, () => {
  it('turns inputs into arguments that cannot become options', () => {
    const { status, called, output } = step({
      INPUT_URL: '\n  http://localhost:3000 \n--allow-writes\n./my site\n',
      INPUT_ONLY: 'blocker,tabber',
      INPUT_SKIP: '',
      INPUT_FAIL_ON: '--no-sandbox',
      INPUT_WAIT: '60; echo owned $(id)',
    });
    assert.equal(status, 0);
    assert.deepEqual(called(), [
      '--only=blocker,tabber',
      '--fail-on=--no-sandbox',
      '--wait=60; echo owned $(id)',
      '--out=12strangers-report',
      '--format=markdown',
      '--',
      'http://localhost:3000',
      '--allow-writes',
      './my site',
    ]);
    assert.equal(output, 'report=12strangers-report\nresult=fine\n');
  });

  it('passes on the exit code and says what it means', () => {
    for (const [code, result] of [
      ['0', 'fine'],
      ['1', 'findings'],
      ['2', 'untested'],
      ['3', 'untested'],
    ] as const) {
      const { status, output } = step({ INPUT_URL: 'dist', FAKE_CODE: code });
      assert.deepEqual([status, output], [Number(code), `report=12strangers-report\nresult=${result}\n`]);
    }
  });

  it('names no report when this run did not write one', () => {
    const old = (folder: string): void => {
      mkdirSync(join(folder, 'report'));
      writeFileSync(join(folder, 'report/report.json'), '{}');
      const yesterday = Date.now() / 1000 - 86_400;
      utimesSync(join(folder, 'report/report.json'), yesterday, yesterday);
    };
    const env = { INPUT_URL: './missing', INPUT_OUT: 'report', FAKE_CODE: '2', FAKE_REPORT: 'no' };
    assert.equal(step(env, old).output, 'report=\nresult=untested\n');
    assert.equal(step(env).output, 'report=\nresult=untested\n');
  });

  it('asks for an address', () => {
    const { status, stdout } = step({ INPUT_URL: ' \n\n' });
    assert.deepEqual([status, stdout], [2, '::error::Set the input url to at least one address or folder.\n']);
  });

  it('cannot be given a second output by the name of a folder', () => {
    const { output } = step({ INPUT_URL: 'dist', INPUT_OUT: 'report\r\nresult=fine', FAKE_CODE: '1' });
    assert.match(output, /^report=(reportresult=fine)?\nresult=findings\n$/);
  });

  it('shows the summary of this run, and never an old one', () => {
    const old = (folder: string): void => {
      mkdirSync(join(folder, 'report'));
      writeFileSync(join(folder, 'report/summary.md'), '12 of 12 strangers got in.');
      const yesterday = Date.now() / 1000 - 86_400;
      utimesSync(join(folder, 'report/summary.md'), yesterday, yesterday);
    };
    const env = { INPUT_URL: 'dist', INPUT_OUT: 'report' };
    assert.equal(step({ ...env, FAKE_SUMMARY: '3 of 12' }, old).summary, '3 of 12');
    assert.equal(step({ ...env, FAKE_CODE: '3' }, old).summary, '');
    assert.equal(step({ ...env, FAKE_SUMMARY: '3 of 12', INPUT_SUMMARY: 'false' }, old).summary, '');
  });
});
