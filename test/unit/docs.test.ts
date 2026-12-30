/** People copy what is in the docs. So the docs are tested like code. */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';
import { type Config, checkConfig } from '../../src/cli/config.ts';
import { workflow } from '../../src/cli/init.ts';
import { GROUPS, parse } from '../../src/cli/options.ts';
import { COMMON_RULES } from '../../src/core/common.ts';
import { LIMITS } from '../../src/core/options.ts';
import { REPOSITORY } from '../../src/project.ts';
import { isFormat } from '../../src/report/formats.ts';
import { STRANGERS } from '../../src/strangers/index.ts';
import { VERSION } from '../../src/version.ts';
import { closedReport, crowdedReport, happyReport, hostileReport, sampleReport } from '../helpers/sample-report.ts';
import { problemsWith } from '../helpers/schema.ts';

const root = join(import.meta.dirname, '../..');
const read = (file: string): string => readFileSync(join(root, file), 'utf8').replaceAll('\r\n', '\n');

const DOCS = [
  ...['README.md', 'CONTRIBUTING.md', 'SECURITY.md', 'SUPPORT.md', 'CODE_OF_CONDUCT.md', 'CHANGELOG.md'],
  ...readdirSync(join(root, 'docs'))
    .filter((name) => name.endsWith('.md'))
    .map((name) => `docs/${name}`),
  'skills/test-website-visitors/SKILL.md',
];
const RULES = new Set([...COMMON_RULES, ...STRANGERS.flatMap((who) => who.rules ?? [])].map((rule) => rule.id));

interface Fence {
  file: string;
  language: string;
  code: string;
}

function fencesIn(file: string): Fence[] {
  return [...read(file).matchAll(/^( *)```(\w*)\n([\s\S]*?)\n\1```$/gm)].map(
    ([, indent = '', language = '', code = '']) => ({
      file,
      language,
      code: code.replace(new RegExp(`^${indent}`, 'gm'), ''),
    }),
  );
}

/** The text without code and comments. */
const proseOf = (file: string): string =>
  read(file)
    .replace(/^( *)```[\s\S]*?\n\1```$/gm, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/`[^`\n]*`/g, '`code`');

/** Everything in the docs that looks like code: blocks and words in backticks. */
const codeIn = (file: string): string[] => [
  ...fencesIn(file).map(({ code }) => code),
  ...[
    ...read(file)
      .replace(/^( *)```[\s\S]*?\n\1```$/gm, '')
      .matchAll(/`([^`\n]+)`/g),
  ].map(([, code = '']) => code),
];

const samples = mkdtempSync(join(makeFolder('test/.tmp'), 'docs-'));
after(() => rmSync(samples, { recursive: true, force: true }));

function makeFolder(name: string): string {
  mkdirSync(join(root, name), { recursive: true });
  return join(root, name);
}

/** Loads a config file from the docs. */
async function load(code: string): Promise<Config> {
  const file = join(samples, `${Math.random().toString(36).slice(2)}.mjs`);
  writeFileSync(
    file,
    code.replaceAll("from '12strangers'", `from '${pathToFileURL(join(root, 'src/index.ts')).href}'`),
  );
  const { default: config } = await import(pathToFileURL(file).href);
  return checkConfig(config, file);
}

const configs = DOCS.flatMap(fencesIn).filter(({ code }) => /^export default /m.test(code));

describe('generated docs', () => {
  it('agree with the code', () => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [join(root, 'scripts/docs.mjs'), '--check'], {
      encoding: 'utf8',
    });
    assert.equal(status, 0, stdout + stderr);
  });

  it('list everything that comes from comparing', () => {
    const page = read('docs/how-it-works.md');
    for (const { id, title } of COMMON_RULES) assert.ok(page.includes(`| [${title}](findings.md#${id}) |`), id);
  });

  it('describe every stranger and every rule', () => {
    const findings = read('docs/findings.md');
    for (const rule of RULES) assert.match(findings, new RegExp(`^### ${rule}$`, 'm'));
    const twelve = read('docs/strangers.md');
    const table = read('README.md');
    for (const { name } of STRANGERS) {
      assert.match(twelve, new RegExp(`^## ${name}$`, 'm'));
      assert.ok(table.includes(`[**${name}**]`), `${name} is missing in the README`);
    }
  });
});

describe('links', () => {
  /** The way GitHub makes an address out of a heading. */
  const anchorsIn = (file: string): Set<string> =>
    new Set(
      [...proseWithCode(file).matchAll(/^#{1,6} (.+)$/gm)].map(([, heading = '']) =>
        heading
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s_-]/gu, '')
          .trim()
          .replaceAll(' ', '-'),
      ),
    );
  const proseWithCode = (file: string): string => read(file).replace(/^( *)```[\s\S]*?\n\1```$/gm, '');

  for (const file of DOCS) {
    it(`lead somewhere: ${file}`, () => {
      const text = proseOf(file);
      const targets = [
        ...[...text.matchAll(/\]\(([^)\s]+)\)/g)].map(([, target = '']) => target),
        ...[...text.matchAll(/\b(?:src|srcset|href)="([^"]+)"/g)].map(([, target = '']) => target),
      ].filter((target) => !/^https?:/.test(target));
      for (const target of targets) {
        const [path = '', anchor] = target.split('#');
        const goal = path === '' ? file : join(dirname(file), path).replaceAll('\\', '/');
        // These pictures are made from a finished version, so a first checkout may not have them.
        if (goal.startsWith('assets/readme/') && !existsSync(join(root, 'assets/readme'))) continue;
        assert.ok(existsSync(join(root, goal)), `${file} links to ${target}, and that does not exist`);
        if (anchor) assert.ok(anchorsIn(goal).has(anchor), `${file} links to ${target}, and there is no such heading`);
      }
    });
  }
});

describe('commands', () => {
  /** Options of npm, Playwright, Claude Code, Codex and our own scripts that the docs mention. */
  const OTHERS = new Set(['save-dev', 'marketplace', 'channel', 'save-storage', 'package-lock-only', 'page']);
  const known = new Set(GROUPS.flatMap((group) => group.options.map((option) => option.name)));

  it('name only options that exist', () => {
    // A style sheet has names that start with two dashes as well.
    const isStyle = (code: string): boolean => /[{};]\s*$/.test(code) || /var\(--/.test(code);
    for (const file of DOCS)
      for (const code of codeIn(file).filter((one) => !isStyle(one)))
        for (const [, name = ''] of code.matchAll(/(?<![\w<!-])--([a-z][a-z-]*)/g))
          assert.ok(known.has(name) || OTHERS.has(name), `${file} mentions --${name}`);
  });

  it('explain every option and every setting', () => {
    const page = read('docs/configuration.md');
    for (const name of known) assert.ok(page.includes(`\`--${name}`), `--${name} is not in docs/configuration.md`);
    const [, body = ''] = /export interface Config \{([\s\S]*?)\n\}/.exec(read('src/cli/config.ts')) ?? [];
    const keys = [...body.matchAll(/^ {2}(\w+)\?:/gm)].map(([, key = '']) => key);
    assert.ok(keys.length > 10);
    for (const key of keys) assert.ok(page.includes(`\`${key}\``), `"${key}" is not in docs/configuration.md`);
  });

  /** Splits a line the way a shell does, as far as the docs need it. */
  const split = (line: string): string[] =>
    [...line.matchAll(/(?:"([^"]*)"|[^\s"])+/g)].map(([word]) => word.replaceAll('"', ''));

  it('can be typed as they are', async () => {
    const own = (await Promise.all(configs.map(({ code }) => load(code)))).flatMap(({ strangers }) => strangers ?? []);
    const guests = new Set([...STRANGERS, ...own].map(({ id }) => id));
    let count = 0;
    for (const file of DOCS)
      for (const line of codeIn(file).flatMap((code) => code.split('\n'))) {
        // The command ends where a quotation mark closes that was open before it.
        const [, rest] = /(?:^|[\s"])(?:npx 12strangers|npm run dev --)(?=[\s"]|$)((?:"[^"]*"|[^"])*)/.exec(line) ?? [];
        if (rest === undefined) continue;
        const filled = rest
          .replace(/<address[^>]*>(\.\.\.)?/, 'http://localhost')
          .replace('<rule>', 'blank-page')
          .replace('<stranger>', 'tabber');
        const { command, args, lists } = parse(split(filled));
        for (const id of [...(lists.get('only') ?? []), ...(lists.get('skip') ?? [])])
          assert.ok(guests.has(id), `${file}: there is no stranger "${id}"`);
        for (const id of [...(lists.get('ignore') ?? []), ...(command === 'explain' ? args : [])])
          assert.ok(RULES.has(id), `${file}: there is no rule "${id}"`);
        for (const format of lists.get('format') ?? [])
          assert.ok(isFormat(format), `${file}: there is no format "${format}"`);
        count++;
      }
    assert.ok(count > 40, `only ${count} commands were found`);
  });
});

describe('samples', () => {
  it('are config files that the tool accepts', async () => {
    assert.ok(configs.length >= 5);
    for (const { code } of configs) {
      const config = await load(code);
      assert.ok(Object.keys(config).length > 0);
      for (const { rules = [] } of config.strangers ?? [])
        for (const rule of rules) {
          assert.match(rule.id, /^[a-z][a-z-]+$/);
          assert.ok(rule.title && rule.means && rule.fix);
        }
    }
  });

  it('use the action as it is', () => {
    const yaml = fencesIn('docs/github-action.md').filter(({ language }) => language === 'yaml');
    assert.ok(yaml.some(({ code }) => code === workflow().trimEnd()));
    const inputs = new Set(Object.keys(inputsOf(read('action.yml'))));
    for (const { code } of yaml) {
      const [, own] = code.split(`uses: ${REPOSITORY}@v${VERSION}`);
      if (own === undefined) continue;
      const [settings = ''] = own.split(/^ *- /m);
      const [, indent = ''] = /with:\n( +)/.exec(settings) ?? [];
      const names = [...settings.matchAll(new RegExp(`^${indent}([a-z-]+):`, 'gm'))].map(([, name = '']) => name);
      assert.ok(names.includes('url'));
      for (const name of names) assert.ok(inputs.has(name), `the action has no input "${name}"`);
    }
  });

  it('list the inputs and outputs of the action', () => {
    const action = read('action.yml');
    const page = read('docs/github-action.md');
    const rows = (title: string): string[][] => {
      const [, section = ''] = new RegExp(`\\n## ${title}\\n([\\s\\S]*?)\\n## `).exec(page) ?? [];
      return [...section.matchAll(/^\| `(.+)$/gm)].map(([, row = '']) =>
        `\`${row}`.split('|').map((cell) => cell.trim()),
      );
    };
    const inputs = inputsOf(action);
    assert.deepEqual(
      rows('Inputs').map(([name = '']) => name.replaceAll('`', '')),
      Object.keys(inputs),
    );
    for (const [name = '', , standard = ''] of rows('Inputs')) {
      const value = inputs[name.replaceAll('`', '')];
      if (value) assert.equal(standard, `\`${value}\``, `${name} has another default`);
      else assert.doesNotMatch(standard, /^`[\w-]+`$/, `${name} has no default`);
    }
    const [, outputs = ''] = /\noutputs:\n([\s\S]*?)\nruns:/.exec(action) ?? [];
    assert.deepEqual(
      rows('Outputs').map(([name = '']) => name.replaceAll('`', '')),
      [...outputs.matchAll(/^ {2}([\w-]+):$/gm)].map(([, name = '']) => name),
    );
  });
});

/** Names and defaults. */
function inputsOf(action: string): Record<string, string> {
  const [, inputs = ''] = /\ninputs:\n([\s\S]*?)\noutputs:/.exec(action) ?? [];
  return Object.fromEntries(
    inputs
      .split(/^(?= {2}[\w-]+:$)/m)
      .map((part) => [
        /^ {2}([\w-]+):/.exec(part)?.[1] ?? '',
        (/^ {4}default: (.*)$/m.exec(part)?.[1] ?? '').replace(/^'(.*)'$/, '$1'),
      ]),
  );
}

describe('numbers', () => {
  const WORDS = [
    'zero',
    'one',
    'two',
    'three',
    'four',
    'five',
    'six',
    'seven',
    'eight',
    'nine',
    'ten',
    'eleven',
    'twelve',
  ];
  const word = (n: number): string => WORDS[n] ?? String(n);
  const percent = (n: number): string => `${Math.round(n * 100)}%`;
  const HOW = 'docs/how-it-works.md';
  const WHO = 'docs/strangers.md';

  /** What the docs say, and where the number comes from. */
  const NUMBERS: [file: string, says: (n: number) => string, source: string, from: RegExp][] = [
    [HOW, (n) => `a window of ${n} by 800 pixels`, 'src/core/visit.ts', /viewport: \{ width: (\d+), height: 800 \}/],
    [HOW, (n) => `presses up to ${word(n)} controls`, 'src/core/options.ts', /maxSteps: options\.maxSteps \?\? (\d+)/],
    [
      HOW,
      (n) => `took longer than ${n / 1000} seconds`,
      'src/core/options.ts',
      /timeoutMs: options\.timeoutMs \?\? ([\d_]+)/,
    ],
    [HOW, (n) => `waits ${word(n / 1000)} seconds`, 'src/core/stranger-visits.ts', /COOL_DOWN_MS = ([\d_]+)/],
    [HOW, (n) => `waits up to ${n / 1000} seconds more`, 'src/core/job.ts', /REST_MS = ([\d_]+)/],
    [
      HOW,
      (n) => `less than ${percent(n)} of the words are left`,
      'src/core/common.ts',
      /arrival\.words < .*words \* ([\d.]+)/,
    ],
    [HOW, (n) => `takes more than ${percent(1 - n)} of them away`, 'src/core/common.ts', /s\.words < .* \* ([\d.]+);/],
    [HOW, (n) => `fewer than ${n} words`, 'src/core/common.ts', /isSmall = words < (\d+)/],
    [HOW, (n) => `more than ${percent(n)} of the text is gone`, 'src/core/common.ts', /noticeable = lost > ([\d.]+)/],
    [WHO, (n) => `Presses Tab up to ${n} times`, 'src/strangers/tabber.ts', /MAX_PRESSES = (\d+)/],
    [WHO, (n) => `At up to ${n} stops`, 'src/strangers/tabber.ts', /MAX_PICTURES = (\d+)/],
    [WHO, (n) => `when ${word(n)} stops in a row`, 'src/strangers/tabber.ts', /stops\.slice\(-(\d+)\)/],
    [
      WHO,
      (n) => `a window of ${n} by 256 pixels`,
      'src/strangers/magnifier.ts',
      /viewport: \{ width: (\d+), height: 256 \}/,
    ],
    [
      WHO,
      (n) => `A touch screen of ${n} by 740 pixels`,
      'src/strangers/old-phone.ts',
      /viewport: \{ width: (\d+), height: 740 \}/,
    ],
    [
      WHO,
      (n) => `a connection of ${n} Mbit/s with a delay of 150 ms`,
      'src/strangers/old-phone.ts',
      /downloadThroughput: \(([\d.]+) \*/,
    ],
    [
      WHO,
      (n) => `every second for up to ${n / 1000} seconds`,
      'src/strangers/old-phone.ts',
      /DEAF_LIMIT_MS = ([\d_]+)/,
    ],
    [WHO, (n) => `the wait ends after ${n / 1000} seconds`, 'src/strangers/firewalled.ts', /HANG_MS = ([\d_]+)/],
    [WHO, (n) => `with fewer than ${n} words`, 'src/strangers/assistant.ts', /ENOUGH_WORDS = (\d+)/],
    [
      WHO,
      (n) => `less than ${percent(n)} of the words arrived`,
      'src/strangers/assistant.ts',
      /theirs < yours \* ([\d.]+)/,
    ],
    [WHO, (n) => `${word(n)} screens further down`, 'src/strangers/magnifier.ts', /top: innerHeight \* (\d+)/],
    [WHO, (n) => `falls below ${n} to 1 in the dark`, 'src/strangers/night-owl.ts', /GONE = (\d+)/],
    [WHO, (n) => `at least ${n} to 1 in the light`, 'src/strangers/night-owl.ts', /FINE = (\d+)/],
    [WHO, (n) => `Up to ${word(n)} of these lines`, 'src/strangers/night-owl.ts', /MAX_PICTURES = (\d+)/],
    [WHO, (n) => `after ${n / 1000} seconds is reported`, 'src/strangers/calm-one.ts', /age < (\d+)/],
  ];

  for (const [file, says, source, from] of NUMBERS)
    it(`${source}: ${from.source}`, () => {
      const found = from.exec(read(source))?.[1];
      assert.ok(found, `${source} has changed, so the docs may be wrong`);
      const text = says(Number(found.replaceAll('_', '')));
      assert.ok(read(file).includes(text), `${file} should say "${text}"`);
    });
});

describe('limits', () => {
  it('are the ones that the tool accepts', () => {
    const page = read('docs/configuration.md');
    const says = (option: string, [min, max]: readonly [number, number]): void =>
      assert.match(page, new RegExp(`\`--${option}\`(?: goes)? from ${min} to ${max}\\b`), `the limits of --${option}`);
    says('max-steps', LIMITS.maxSteps);
    says('parallel', LIMITS.parallel);
    says('timeout', LIMITS.timeout);
    const [, min, max] = /'wait', (\d+), (\d+)/.exec(read('src/cli/visit.ts')) ?? [];
    says('wait', [Number(min), Number(max)]);
  });
});

describe('the voice', () => {
  const found = (text: string, what: RegExp): string[] => [...text.matchAll(what)].map(([word]) => word);
  for (const file of DOCS)
    it(`stays plain: ${file}`, () => {
      const text = proseOf(file);
      assert.deepEqual(found(text, /.{0,30}[–—].{0,30}/g), [], 'no long dashes');
      assert.deepEqual(found(text, /.{0,30}(?<!\[)!(?!\[).{0,30}/g), [], 'no exclamation marks');
      assert.deepEqual(found(text, /\p{Extended_Pictographic}/gu), [], 'no emoji');
      // The words in findings.md come from src, and there "just" can also mean "barely".
      if (file !== 'docs/findings.md')
        assert.deepEqual(
          found(text, /.{0,30}\b(simply|just|powerful|seamless\w*|blazing\w*|effortless\w*)\b.{0,30}/gi),
          [],
          'no filler',
        );
    });
});

describe('report.schema.json', () => {
  const schema = JSON.parse(read('docs/report.schema.json'));

  it('fits every report', () => {
    for (const make of [sampleReport, happyReport, closedReport, crowdedReport, hostileReport])
      assert.deepEqual(problemsWith(JSON.parse(JSON.stringify(make())), schema), [], make.name);
  });

  it('notices what does not fit', () => {
    // biome-ignore lint/suspicious/noExplicitAny: the point is to damage it
    const damaged = (damage: (report: any) => void): string[] => {
      const report = JSON.parse(JSON.stringify(sampleReport()));
      damage(report);
      return problemsWith(report, schema);
    };
    const cases: Record<string, string[]> = {
      'another version': damaged((r) => (r.schemaVersion = 2)),
      'an unknown verdict': damaged((r) => (r.pages[0].visits[0].verdict = 'left')),
      'a missing part': damaged((r) => delete r.totals.gotIn),
      'an extra part': damaged((r) => (r.pages[0].extra = true)),
      'an unknown exhibit': damaged(
        (r) =>
          (r.pages[0].visits.find((v: { findings: unknown[] }) => v.findings.length > 0).findings[0].exhibits = [
            { kind: 'video' },
          ]),
      ),
      'a date that is none': damaged((r) => (r.startedAt = 'yesterday')),
    };
    for (const [name, problems] of Object.entries(cases)) assert.notEqual(problems.length, 0, name);
  });
});
