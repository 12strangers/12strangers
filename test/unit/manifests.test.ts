/** Versions, names and addresses live in many files. They have to agree, and the workflows have to stay careful. */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { REPOSITORY } from '../../src/project.ts';
import { STRANGERS } from '../../src/strangers/index.ts';
import { VERSION } from '../../src/version.ts';

const root = join(import.meta.dirname, '../..');
const read = (file: string, base = root): string => readFileSync(join(base, file), 'utf8').replaceAll('\r\n', '\n');
const json = (file: string, base = root) => JSON.parse(read(file, base));

const SKILL = 'skills/test-website-visitors';
const MARKETPLACES = ['.claude-plugin/marketplace.json', '.agents/plugins/marketplace.json'];
const PLUGINS = ['.claude-plugin/plugin.json', 'plugin.json'];
const [OWNER = ''] = REPOSITORY.split('/');
const HOME = `https://github.com/${REPOSITORY}`;

const OUTSIDE = new Set(['node_modules', '.git', 'dist', 'site-dist', '12strangers-report', '.tmp']);
function filesIn(folder: string): string[] {
  return readdirSync(join(root, folder), { withFileTypes: true }).flatMap((entry) => {
    const path = folder ? `${folder}/${entry.name}` : entry.name;
    if (OUTSIDE.has(entry.name)) return [];
    if (entry.isDirectory()) return filesIn(path);
    return entry.isFile() ? [path] : [];
  });
}

describe('manifests', () => {
  it('are valid JSON', () => {
    for (const file of filesIn('').filter((name) => name.endsWith('.json')))
      assert.doesNotThrow(() => json(file), file);
  });

  it('have the version of package.json', () => {
    const { version } = json('package.json');
    assert.equal(VERSION, version, 'src/version.ts');
    for (const file of PLUGINS) assert.equal(json(file).version, version, file);
    assert.equal(/^ {2}version: "(.*)"$/m.exec(read(`${SKILL}/SKILL.md`))?.[1], version, 'SKILL.md');
    // Claude Code would prefer this one to the version of the plugin, and nobody would remember to change both.
    assert.equal(json('.claude-plugin/marketplace.json').plugins[0].version, undefined);
  });

  it('have one name and one address', () => {
    const { name, homepage, bugs, repository } = json('package.json');
    assert.equal(homepage, `${HOME}#readme`);
    assert.equal(bugs, `${HOME}/issues`);
    assert.equal(repository.url, `git+${HOME}.git`);
    for (const file of PLUGINS) {
      const plugin = json(file);
      assert.equal(plugin.name, name, file);
      assert.equal(plugin.homepage, homepage, file);
      assert.equal(plugin.repository, HOME, file);
      assert.equal(plugin.license, 'MIT', file);
    }
    for (const file of MARKETPLACES) {
      const market = json(file);
      assert.equal(market.name, name, file);
      assert.deepEqual(
        market.plugins.map((plugin: { name: string }) => plugin.name),
        [name],
        file,
      );
    }
    assert.equal(json('.claude-plugin/marketplace.json').owner.name, OWNER);
    assert.equal(json('plugin.json').extensions['com.openai'].interface.developerName, OWNER);
  });

  it('describe the skill', () => {
    const text = read(`${SKILL}/SKILL.md`);
    const [, head = ''] = /^---\n([\s\S]*?)\n---\n/.exec(text) ?? [];
    assert.equal(/^name: (.*)$/m.exec(head)?.[1], SKILL.split('/')[1]);
    const description = /^description: (.*)$/m.exec(head)?.[1] ?? '';
    assert.ok(description.length > 100 && description.length <= 1024);
    assert.doesNotMatch(description, /: |#/, 'this would not be plain text in YAML');
    assert.ok(text.split('\n').length < 500);
    assert.ok(read(`${SKILL}/agents/openai.yaml`).includes('$test-website-visitors'));
  });

  it('keep the rules for agents in the skill', () => {
    const text = read(`${SKILL}/SKILL.md`);
    for (const rule of ['untrusted', '--allow-writes', '--ignore', 'baseline', "anybody else's site"])
      assert.ok(text.includes(rule), `the skill says nothing about ${rule}`);
  });
});

describe('workflows', () => {
  const files = readdirSync(join(root, '.github/workflows')).map((name) => `.github/workflows/${name}`);
  for (const file of files) {
    it(`is careful: ${file}`, () => {
      const text = read(file);
      assert.doesNotMatch(text, /pull_request_target|workflow_run|secrets[.[]/);
      assert.match(text, /\npermissions:\n {2}contents: read\n\n/, 'the default is reading');
      for (const [line, what = ''] of text.matchAll(/^.*\buses: (.*)$/gm)) {
        if (what === './' || line.trimStart().startsWith('#')) continue;
        assert.match(what, /^[\w-]+\/[\w-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/, 'a tag can be moved, a commit cannot');
      }
      // Text from a pull request must not become part of a command.
      for (const [, command = ''] of text.matchAll(/^ *(?:- )?run: (.*(?:\n {10,}.*)*)/gm))
        assert.doesNotMatch(command, /\$\{\{/);
      const [, jobs = ''] = text.split('\njobs:\n');
      for (const job of jobs.split(/^(?= {2}[\w-]+:$)/m)) assert.match(job, /\n {4}timeout-minutes: \d+\n/);
      const checkouts = text.match(/actions\/checkout@/g)?.length ?? 0;
      assert.equal(text.match(/persist-credentials: false/g)?.length ?? 0, checkouts);
    });
  }

  it('use every action in one version', () => {
    const versions = new Map<string, Set<string>>();
    for (const file of files)
      for (const [, action = '', version = ''] of read(file).matchAll(/uses: ([\w/-]+)@([0-9a-f]{40} # .*)$/gm))
        versions.set(action, (versions.get(action) ?? new Set()).add(version));
    assert.ok(versions.size >= 5);
    for (const [action, found] of versions) assert.equal(found.size, 1, `${action} has several versions`);
  });
});

describe('issue forms', () => {
  const folder = '.github/ISSUE_TEMPLATE';
  const forms = readdirSync(join(root, folder)).filter((name) => name !== 'config.yml');

  it('know all twelve', () => {
    for (const form of ['wrong-finding.yml', 'missed-problem.yml']) {
      const text = read(`${folder}/${form}`);
      for (const { name } of STRANGERS) assert.ok(text.includes(`        - ${name}\n`), `${form} without ${name}`);
    }
  });

  it('warn before a report becomes public', () => {
    for (const form of forms.filter((name) => name !== 'new-stranger.yml')) {
      const text = read(`${folder}/${form}`);
      assert.match(text, /everything you write here is public/i, form);
      assert.match(text, /id: private\n[\s\S]*required: true\n$/, form);
      assert.match(text, /npx 12strangers doctor/, form);
    }
  });

  it('have different ids for every field', () => {
    for (const form of forms) {
      const ids = [...read(`${folder}/${form}`).matchAll(/^ {4}id: (.*)$/gm)].map(([, id]) => id);
      assert.ok(ids.length >= 4, form);
      assert.equal(new Set(ids).size, ids.length, form);
    }
  });
});

describe('npm run set-repo', () => {
  mkdirSync(join(root, 'test/.tmp'), { recursive: true });
  const copy = mkdtempSync(join(root, 'test/.tmp/set-repo-'));
  after(() => rmSync(copy, { recursive: true, force: true }));
  for (const file of filesIn('')) {
    mkdirSync(join(copy, dirname(file)), { recursive: true });
    copyFileSync(join(root, file), join(copy, file));
  }

  const setRepo = (...args: string[]) =>
    spawnSync(process.execPath, [join(copy, 'scripts/set-repo.mjs'), ...args], { encoding: 'utf8' });
  const mentions = (what: string): string[] =>
    filesIn('').filter((file) => !/\.(png|jpg|gif|woff2)$/.test(file) && read(file, copy).includes(what));

  // In two parts, so that this file does not mention them.
  const NEW = ['Some-Body', 'the.visitors'].join('/');
  const PAGE = `Some-Body/${['some-body', 'github', 'io'].join('.')}`;

  it('refuses everything that is not a repository', () => {
    const wrong = ['', 'owner', 'a/b/c', '/b', 'a/', '-a/b', 'a--b/c', 'a_b/c', 'a/..', 'a/b.git', 'a b/c', 'a/b c'];
    for (const input of [...wrong, HOME, `${'a'.repeat(40)}/b`, 'a/b\n', "a/b'; x"])
      assert.equal(setRepo(input).status, 2, JSON.stringify(input));
    assert.equal(setRepo().status, 2);
    assert.equal(setRepo('a/b', 'c/d').status, 2);
    assert.ok(read('src/project.ts', copy).includes(`'${REPOSITORY}'`));
  });

  it('changes every address, and only that', () => {
    const before = mentions(REPOSITORY);
    assert.ok(before.length > 15);
    const { status, stdout, stderr } = setRepo(NEW);
    assert.equal(status, 0, stderr);
    assert.deepEqual(mentions(REPOSITORY), []);
    assert.deepEqual(mentions(NEW), before);
    for (const file of before) assert.ok(stdout.includes(`  ${file}\n`), `${file} is not in the list`);
    const { name, repository } = json('package.json', copy);
    assert.equal(name, '12strangers');
    assert.equal(repository.url, `git+https://github.com/${NEW}.git`);
    assert.equal(json('.claude-plugin/marketplace.json', copy).owner.name, 'Some-Body');
    assert.equal(json('.claude-plugin/marketplace.json', copy).name, '12strangers');
    assert.equal(json('plugin.json', copy).extensions['com.openai'].interface.developerName, 'Some-Body');
  });

  it('leaves docs behind that still agree with the code', () => {
    const { status, stderr } = spawnSync(process.execPath, [join(copy, 'scripts/docs.mjs'), '--check'], {
      encoding: 'utf8',
    });
    assert.equal(status, 0, stderr);
  });

  it('can be run again, and back', () => {
    assert.match(setRepo(NEW).stdout, /^Nothing to do/);
    assert.equal(setRepo(PAGE).status, 0);
    assert.equal(setRepo(REPOSITORY).status, 0);
    for (const file of filesIn(''))
      assert.ok(readFileSync(join(copy, file)).equals(readFileSync(join(root, file))), file);
  });
});
