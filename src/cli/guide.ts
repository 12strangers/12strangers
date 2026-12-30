/** The commands that explain things: help, list and explain. */

import { closest } from '../core/closest.ts';
import { COMMON_RULES } from '../core/common.ts';
import { UsageError } from '../core/options.ts';
import type { Rule, StrangerDefinition } from '../core/types.ts';
import { HOMEPAGE } from '../project.ts';
import { columns, wrap } from '../report/text.ts';
import { STRANGERS } from '../strangers/index.ts';
import { bold, dim, green, type Io, red, yellow } from './io.ts';
import { COMMANDS, GROUPS, type OptionInfo } from './options.ts';

export function helpText(io: Io): string {
  const label = (option: OptionInfo): string =>
    `--${option.name}${option.value ? ` <${option.value.replaceAll('"', '')}>` : ''}`;
  const table = (rows: [string, string][], left: number): string[] =>
    rows.flatMap(([name, help]) => {
      const lines = wrap(help, io.width - left - 4);
      const head =
        columns(name) >= left
          ? [`  ${name}`, `  ${' '.repeat(left)}${lines[0]}`]
          : [`  ${name.padEnd(left)}${lines[0]}`];
      return [...head, ...lines.slice(1).map((line) => `  ${' '.repeat(left)}${line}`)];
    });
  return [
    `${bold(io, '12 Strangers')}  It works for you. We sent 12 strangers.`,
    '',
    bold(io, 'Commands'),
    ...table(
      COMMANDS.map((c) => [`12strangers ${c.usage}`, c.help]),
      40,
    ),
    ...GROUPS.flatMap((group) => [
      '',
      bold(io, group.title),
      ...table(
        group.options.map((o) => [label(o), o.help]),
        28,
      ),
    ]),
    '',
    bold(io, 'Exit codes'),
    '  0 fine             1 somebody was turned away',
    '  2 wrong usage      3 the page could not be tested',
    '',
    dim(io, `${HOMEPAGE}#readme`),
    '',
  ].join('\n');
}

/** `strangers` are the twelve, and the ones from the config file. */
export function listText(io: Io, strangers: readonly StrangerDefinition[] = STRANGERS): string {
  const out: string[] = [''];
  for (const [index, who] of strangers.entries()) {
    out.push(`  ${String(index + 1).padStart(2)}. ${bold(io, who.name)}  ${dim(io, who.id)}`);
    for (const line of wrap(who.line, io.width - 6)) out.push(`      ${line}`);
    out.push('');
  }
  out.push(dim(io, '  Send one of them alone: 12strangers <address> --only blocker'), '');
  return out.join('\n');
}

export function explainText(
  id: string | undefined,
  io: Io,
  strangers: readonly StrangerDefinition[] = STRANGERS,
): string {
  if (!id) return overview(io, strangers);
  const rules = allRules(strangers);
  const found = rules.find(({ rule }) => rule.id === id);
  if (!found) {
    const near = closest(
      id,
      rules.map(({ rule }) => rule.id),
    );
    throw new UsageError(
      `There is no rule called "${id}".${near ? ` Did you mean "${near}"?` : ' Run "12strangers explain" to see them all.'}`,
    );
  }
  const { rule, who } = found;
  const paragraph = (text: string): string[] => wrap(text, io.width - 4).map((line) => `  ${line}`);
  const out = [
    '',
    `  ${bold(io, rule.title)}  ${severity(rule, io)}`,
    `  ${dim(io, `${rule.id} · ${who ? `reported by ${who.name}` : 'any stranger can report it'}`)}`,
    '',
    ...paragraph(rule.means),
    '',
    `  ${bold(io, 'How to fix it')}`,
    ...paragraph(rule.fix),
    '',
  ];
  if (rule.example) {
    const code = (text: string): string[] => text.split('\n').map((line) => `    ${line}`);
    out.push(
      `  ${red(io, 'Before')}`,
      ...code(rule.example.before),
      '',
      `  ${green(io, 'After')}`,
      ...code(rule.example.after),
      '',
    );
  }
  for (const ref of rule.refs ?? []) out.push(`  ${ref.label}`, `  ${dim(io, ref.url)}`);
  if (rule.refs?.length) out.push('');
  return out.join('\n');
}

function overview(io: Io, strangers: readonly StrangerDefinition[]): string {
  const rows = (rules: Rule[]): string[] => rules.map((rule) => `    ${rule.id.padEnd(23)} ${rule.title}`);
  return [
    '',
    ...strangers.flatMap((who) => (who.rules?.length ? [`  ${bold(io, who.name)}`, ...rows(who.rules), ''] : [])),
    `  ${bold(io, 'Any stranger')}`,
    ...rows(COMMON_RULES),
    '',
    dim(io, '  Read about one of them: 12strangers explain frozen-text'),
    '',
  ].join('\n');
}

function severity(rule: Rule, io: Io): string {
  if (rule.severity === 'blocker') return red(io, 'turns people away');
  if (rule.severity === 'friction') return yellow(io, 'makes people struggle');
  return dim(io, 'worth knowing');
}

export function allRules(
  strangers: readonly StrangerDefinition[] = STRANGERS,
): { rule: Rule; who?: StrangerDefinition }[] {
  return [
    ...strangers.flatMap((who) => (who.rules ?? []).map((rule) => ({ rule, who }))),
    ...COMMON_RULES.map((rule) => ({ rule })),
  ];
}
