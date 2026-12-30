import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { initCommand, workflow } from '../../src/cli/init.ts';
import { REPOSITORY } from '../../src/project.ts';
import { VERSION } from '../../src/version.ts';
import { emptyFolder, listenIn, sweep } from '../helpers/fakes.ts';

const ROOM = emptyFolder('cli-init');
after(() => sweep(ROOM));

describe('init', () => {
  it('writes a workflow and says where', () => {
    const folder = join(ROOM, 'new');
    mkdirSync(folder);
    const io = listenIn();
    assert.equal(initCommand(io, folder), 0);
    assert.equal(readFileSync(join(folder, '.github/workflows/12strangers.yml'), 'utf8'), workflow());
    assert.match(io.said.out, /Wrote \.github\/workflows\/12strangers\.yml/);
    assert.deepEqual(readdirSync(folder), ['.github']);
  });

  it('never overwrites a workflow', () => {
    const folder = join(ROOM, 'old');
    mkdirSync(join(folder, '.github/workflows'), { recursive: true });
    const file = join(folder, '.github/workflows/12strangers.yml');
    writeFileSync(file, 'mine');
    const io = listenIn();
    assert.equal(initCommand(io, folder), 0);
    assert.equal(readFileSync(file, 'utf8'), 'mine');
    assert.match(io.said.out, /already there/);
  });
});

describe('the workflow', () => {
  const text = workflow();
  const lines = text.split('\n');

  it('uses this version of the action', () => {
    assert.ok(text.includes(`- uses: ${REPOSITORY}@v${VERSION}\n`));
    assert.ok(workflow('somebody/else', '9.9.9').includes('- uses: somebody/else@v9.9.9\n'));
  });

  it('is YAML that GitHub can read', () => {
    assert.ok(text.endsWith('\n') && !text.endsWith('\n\n'));
    assert.doesNotMatch(text, /\t| \n/);
    for (const line of lines.filter(Boolean)) {
      assert.equal((/^ */.exec(line)?.[0] ?? '').length % 2, 0, line);
      // A comment, a key with or without a value, or an item of a list.
      assert.match(line, /^ *(#|(- )?[\w-]+:( \S.*)?$)/, line);
      // These need quotes at the start of a value.
      assert.doesNotMatch(line, /^ *(- )?[\w-]+: [&*!|>%@`{[]/, line);
    }
    const top = lines.filter((line) => /^\w/.test(line)).map((line) => line.split(':')[0]);
    assert.deepEqual(top, ['name', 'on', 'permissions', 'jobs']);
  });

  it('may read the code and nothing else', () => {
    assert.match(text, /^permissions:\n {2}contents: read\n\n/m);
    // This trigger would hand the secrets of the project to every pull request.
    assert.doesNotMatch(text, /pull_request_target|secrets\./);
  });

  it('keeps the expressions of GitHub', () => {
    const found = text.match(/(?<=\$)\{\{.*?\}\}/g) ?? [];
    assert.deepEqual(found, [
      '{{ !cancelled() && steps.strangers.outputs.report }}',
      '{{ steps.strangers.outputs.report }}',
    ]);
  });
});
