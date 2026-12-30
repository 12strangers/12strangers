import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { VERSION } from '../../src/version.ts';
import { emptyFolder, sweep } from '../helpers/fakes.ts';

const MAIN = fileURLToPath(new URL('../../src/cli/main.ts', import.meta.url));
const ROOM = emptyFolder('cli-main');
after(() => sweep(ROOM));

/** Starts the real program and reads what comes out of its pipes. */
function start(...argv: string[]) {
  const { DEBUG: _, ...env } = process.env;
  const { status, stdout, stderr } = spawnSync(process.execPath, [MAIN, ...argv], { cwd: ROOM, env, encoding: 'utf8' });
  return { status, stdout, stderr };
}

/** A config file in which something goes wrong while nobody is looking. */
function configWith(name: string, code: string): string {
  writeFileSync(join(ROOM, name), `${code}\nexport default {};\n`);
  return name;
}

describe('the program', () => {
  it('answers and ends with the code of the command', () => {
    assert.deepEqual(start('--version'), { status: 0, stdout: `${VERSION}\n`, stderr: '' });
    const lost = start('./nowhere');
    assert.deepEqual([lost.status, lost.stdout], [2, '']);
    assert.match(lost.stderr, /^Oops\. There is nothing at .*nowhere\.\n$/);
  });

  it('never ends with "findings" when something breaks where nobody waits for it', () => {
    const rejected = configWith(
      'rejected.mjs',
      "Promise.reject(new Error('lost at https://a.example/?token=s3cr3t'));",
    );
    // JSON.parse quotes what it could not read, and that can come from a page.
    const quoted = configWith(
      'quoted.mjs',
      `Promise.reject(new Error('::error::\\u001b]0;pwned\\u0007\\u001b[31mred\\n::set-output name=x::y'));`,
    );
    const thrown = configWith(
      'thrown.mjs',
      "setTimeout(() => { throw new Error('too late'); });\nawait new Promise(() => setTimeout(() => 0, 5000));",
    );
    const said = 'Something broke, and it was not your site.\nError: ';
    for (const [config, error] of [
      [rejected, 'lost at https://a.example/?token=…'],
      [thrown, 'too late'],
      [quoted, '::error::red ::set-output name=x::y'],
    ] as const) {
      const { status, stderr } = start('list', '--config', config);
      assert.deepEqual([status, stderr], [3, `${said}${error}\n`]);
    }
  });
});
