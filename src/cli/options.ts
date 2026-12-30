/** Every command and option, in one table. The parser, the help text and the docs all read it. */

import { parseArgs } from 'node:util';
import { closest } from '../core/closest.ts';
import { UsageError } from '../core/options.ts';

export interface OptionInfo {
  name: string;
  /** What stands in for the value in the help text. Without it, the option is a switch. */
  value?: string;
  many?: boolean;
  help: string;
}

export interface OptionGroup {
  title: string;
  options: OptionInfo[];
}

export const COMMANDS: { usage: string; help: string }[] = [
  { usage: '<address or folder>...', help: 'Send 12 strangers to one or more pages' },
  { usage: 'demo [--fixed]', help: 'Try it on a bakery that turns people away' },
  { usage: 'list', help: 'Meet the strangers' },
  { usage: 'explain [rule]', help: 'What a finding means and how to fix it' },
  { usage: 'init', help: 'Add a GitHub workflow to this project' },
  { usage: 'doctor', help: 'Check that everything it needs is there' },
];

export const GROUPS: OptionGroup[] = [
  {
    title: 'Who and what',
    options: [
      { name: 'only', value: 'ids', many: true, help: 'Send only these strangers, for example --only blocker,tabber' },
      { name: 'skip', value: 'ids', many: true, help: 'Leave these strangers at home' },
      { name: 'ignore', value: 'rules', many: true, help: 'Do not report these rules' },
      {
        name: 'consent',
        value: 'choice',
        help: 'What normal visitors do with a cookie banner: accept (default), decline or ignore',
      },
      { name: 'max-steps', value: 'number', help: 'Most controls to try on a page (default 8)' },
      { name: 'wait-for', value: 'selector', help: 'Wait until this element is visible before looking at the page' },
    ],
  },
  {
    title: 'Getting in',
    options: [
      {
        name: 'header',
        value: '"Name: value"',
        many: true,
        help: 'Extra header, sent only to your own origin. Use "Name: env:VARIABLE" to keep secrets out of the command',
      },
      { name: 'storage-state', value: 'file', help: 'Playwright storage state, for pages behind a login' },
      { name: 'wait', value: 'seconds', help: 'Wait this long for a local server to come up' },
      {
        name: 'allow-writes',
        help: 'Let scripts save, order and delete while controls are tried: POST, PUT, PATCH, DELETE and WebSockets',
      },
    ],
  },
  {
    title: 'Results',
    options: [
      { name: 'out', value: 'folder', help: 'Where the report goes (default 12strangers-report)' },
      {
        name: 'format',
        value: 'list',
        many: true,
        help: 'More files to write: markdown, junit, badge, card, text or agent. HTML and JSON are always written',
      },
      { name: 'open', help: 'Open the report when it is ready' },
      { name: 'json', help: 'Print the JSON report instead of the summary' },
      { name: 'agent', help: 'Print a short report for a coding agent instead of the summary' },
      { name: 'quiet', help: 'Print nothing but errors' },
      {
        name: 'fail-on',
        value: 'verdict',
        help: 'When to exit with code 1: turned-away (default), struggled or never',
      },
      { name: 'baseline', value: 'file', help: 'Known findings that should not fail the run' },
      { name: 'update-baseline', help: 'Write everything found now into the baseline file' },
    ],
  },
  {
    title: 'Browser',
    options: [
      {
        name: 'browser',
        value: 'name or path',
        help: 'chrome, msedge, chromium or a full path (default: the first one found)',
      },
      { name: 'headed', help: 'Show the browser windows' },
      { name: 'parallel', value: 'number', help: 'Strangers on the page at the same time' },
      { name: 'timeout', value: 'seconds', help: 'Longest visit (default 90)' },
      { name: 'no-sandbox', help: 'Turn the browser sandbox off, for containers that cannot run it' },
    ],
  },
  {
    title: 'Other',
    options: [
      { name: 'config', value: 'file', help: 'Config file (default: 12strangers.config.js, .mjs or .json)' },
      { name: 'fixed', help: 'With demo: visit the repaired bakery' },
      { name: 'help', help: 'Show this text' },
      { name: 'version', help: 'Show the version' },
    ],
  },
];

const ALL = GROUPS.flatMap((group) => group.options);
const SHORT: Record<string, string> = { help: 'h', version: 'v', out: 'o' };
export const VERBS = ['demo', 'list', 'explain', 'init', 'doctor', 'help'];

export interface Parsed {
  command: string;
  args: string[];
  /** Values by option name. Lists are split at commas and spaces, except headers. */
  text: Map<string, string>;
  lists: Map<string, string[]>;
  flags: Set<string>;
}

export function parse(argv: string[]): Parsed {
  const options: NonNullable<Parameters<typeof parseArgs>[0]>['options'] = {};
  for (const { name, value, many } of ALL) {
    const short = SHORT[name];
    options[name] = {
      type: value ? 'string' : 'boolean',
      ...(many ? { multiple: true } : {}),
      ...(short ? { short } : {}),
    };
  }
  let result: ReturnType<typeof parseArgs>;
  try {
    result = parseArgs({ args: argv, options, allowPositionals: true, strict: true, tokens: true });
  } catch (error) {
    throw new UsageError(friendly(error));
  }
  const parsed: Parsed = {
    command: 'visit',
    args: result.positionals,
    text: new Map(),
    lists: new Map(),
    flags: new Set(),
  };
  for (const [name, value] of Object.entries(result.values)) {
    if (typeof value === 'string') parsed.text.set(name, value);
    else if (Array.isArray(value))
      parsed.lists.set(name, name === 'header' ? value.map(String) : splitList(value.map(String)));
    else if (value) parsed.flags.add(name);
  }
  // After a "--" everything is an address, so a folder can be called "demo".
  const [first] = parsed.args;
  const kind = result.tokens?.find((token) => token.kind !== 'option')?.kind;
  if (first && kind === 'positional' && VERBS.includes(first)) {
    parsed.command = first;
    parsed.args = parsed.args.slice(1);
  }
  if (parsed.flags.has('help')) parsed.command = 'help';
  if (parsed.flags.has('version')) parsed.command = 'version';
  const extra = parsed.args[parsed.command === 'explain' ? 1 : 0];
  if (extra !== undefined && !['visit', 'help', 'version'].includes(parsed.command))
    throw new UsageError(
      `${parsed.command === 'explain' ? 'I can explain one rule at a time' : `"${parsed.command}" stands alone`}, so I do not know what to do with "${extra}".`,
    );
  return parsed;
}

/** At spaces too: PowerShell takes `a,b` for an array, and an installed command gets it as "a b". */
const splitList = (values: string[]): string[] => values.flatMap((v) => v.split(/[\s,]+/)).filter(Boolean);

function friendly(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const unknown = /Unknown option '(-{1,2}[^']*)'/.exec(text)?.[1];
  if (unknown) {
    const near = closest(
      unknown.replace(/^-+/, ''),
      ALL.map((o) => o.name),
    );
    return `There is no option ${unknown}.${near ? ` Did you mean --${near}?` : ''}`;
  }
  const [, name, problem] =
    /Option '(?:-\w, )?(--[\w-]+)[^']*' (argument missing|argument is|does not)/.exec(text) ?? [];
  if (problem === 'does not') return `${name} does not take a value.`;
  if (problem === 'argument is') return `${name} needs a value. If it starts with a dash, write ${name}=<value>.`;
  if (problem) return `${name} needs a value.`;
  return text.split('. ')[0] ?? text;
}

export function numberFrom(parsed: Parsed, name: string, min: number, max: number): number | undefined {
  const raw = parsed.text.get(name);
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min || value > max || raw.trim() === '')
    throw new UsageError(`--${name} needs a number from ${min} to ${max}, not "${raw}".`);
  return value;
}

export function choiceFrom<T extends string>(parsed: Parsed, name: string, choices: readonly T[]): T | undefined {
  const raw = parsed.text.get(name);
  if (raw === undefined) return undefined;
  const found = choices.find((choice) => choice === raw);
  if (!found) throw new UsageError(`--${name} can be ${choices.join(', ')}, not "${raw}".`);
  return found;
}
