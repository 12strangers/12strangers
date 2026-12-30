/** Finds and reads the config file, and merges it with the command line. The command line wins. */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { closest } from '../core/closest.ts';
import { CONSENT, checkHeader, LIMITS, UsageError } from '../core/options.ts';
import type { ConsentChoice, StrangerDefinition } from '../core/types.ts';
import { FORMATS, type Format } from '../report/formats.ts';

export const FAIL_ON = ['turned-away', 'struggled', 'never'] as const;
export type FailOn = (typeof FAIL_ON)[number];

/** What a config file can contain. Every key is optional. */
export interface Config {
  /** Addresses or folders to visit when none is given on the command line. */
  urls?: string[];
  only?: string[];
  skip?: string[];
  ignore?: string[];
  /** Your own strangers. */
  strangers?: StrangerDefinition[];
  consent?: ConsentChoice;
  maxSteps?: number;
  waitFor?: string;
  /** Header values may be `env:NAME`. */
  headers?: Record<string, string>;
  storageState?: string;
  allowWrites?: boolean;
  out?: string;
  format?: Format[];
  failOn?: FailOn;
  baseline?: string;
  browser?: string;
  parallel?: number;
  /** Seconds. */
  timeout?: number;
}

const NAMES = ['12strangers.config.js', '12strangers.config.mjs', '12strangers.config.json'];

type Kind = 'text' | 'number' | 'switch' | 'list' | 'strangers' | 'headers';
const KEYS: Record<keyof Config, Kind> = {
  urls: 'list',
  only: 'list',
  skip: 'list',
  ignore: 'list',
  strangers: 'strangers',
  consent: 'text',
  maxSteps: 'number',
  waitFor: 'text',
  headers: 'headers',
  storageState: 'text',
  allowWrites: 'switch',
  out: 'text',
  format: 'list',
  failOn: 'text',
  baseline: 'text',
  browser: 'text',
  parallel: 'number',
  timeout: 'number',
};

export async function loadConfig(folder: string, given?: string): Promise<Config> {
  const file = given
    ? resolve(folder, given)
    : NAMES.map((name) => resolve(folder, name)).find((path) => existsSync(path));
  if (!file) return {};
  if (!existsSync(file)) throw new UsageError(`There is no config file at ${file}.`);
  let content: unknown;
  try {
    content = file.endsWith('.json')
      ? JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
      : ((await import(pathToFileURL(file).href)) as { default?: unknown }).default;
  } catch (error) {
    // The message of the parser quotes the file, and there can be a password in it.
    if (file.endsWith('.json') && error instanceof SyntaxError) {
      const [, place = ''] = /( at position \d+.*)$/s.exec(error.message) ?? [];
      throw new UsageError(`${file} is not valid JSON${place}. Look for a missing quotation mark or a comma too many.`);
    }
    throw new UsageError(`Could not read ${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
  return checkConfig(content, file);
}

/** Checks names and types, because a typo in a config file is easy to miss. */
export function checkConfig(content: unknown, file: string): Config {
  if (typeof content !== 'object' || content === null || Array.isArray(content))
    throw new UsageError(`${file} has to export an object.`);
  for (const [key, value] of Object.entries(content)) {
    if (key === '$schema') continue;
    const kind = Object.hasOwn(KEYS, key) ? KEYS[key as keyof Config] : undefined;
    if (!kind) {
      const near = closest(key, Object.keys(KEYS));
      throw new UsageError(`${file}: "${key}" is not a setting.${near ? ` Did you mean "${near}"?` : ''}`);
    }
    if (!fits(kind, value)) throw new UsageError(`${file}: "${key}" has to be ${EXPECTED[kind]}.`);
  }
  const config = content as Config;
  oneOf(file, 'consent', config.consent, CONSENT);
  oneOf(file, 'failOn', config.failOn, FAIL_ON);
  for (const format of config.format ?? []) oneOf(file, 'format', format, Object.keys(FORMATS));
  for (const [key, [min, max]] of Object.entries(LIMITS)) {
    const value = config[key as keyof typeof LIMITS] ?? min;
    if (value < min || value > max) throw new UsageError(`${file}: "${key}" has to be a number from ${min} to ${max}.`);
  }
  return config;
}

const EXPECTED: Record<Kind, string> = {
  text: 'text',
  number: 'a number',
  switch: 'true or false',
  list: 'a list of texts',
  strangers: 'a list of strangers made with defineStranger',
  headers: 'an object with a text for every header',
};

function fits(kind: Kind, value: unknown): boolean {
  const isText = (v: unknown): v is string => typeof v === 'string';
  switch (kind) {
    case 'text':
      return isText(value);
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'switch':
      return typeof value === 'boolean';
    case 'list':
      return Array.isArray(value) && value.every(isText);
    case 'headers':
      return typeof value === 'object' && value !== null && !Array.isArray(value) && Object.values(value).every(isText);
    case 'strangers':
      return (
        Array.isArray(value) &&
        value.every(
          (s: Partial<StrangerDefinition> | null) =>
            isText(s?.id) && isText(s?.name) && isText(s?.line) && isText(s?.welcome),
        )
      );
  }
}

function oneOf(file: string, key: string, value: string | undefined, choices: readonly string[]): void {
  if (value !== undefined && !choices.includes(value))
    throw new UsageError(`${file}: "${key}" can be ${choices.join(', ')}, not "${value}".`);
}

/** `env:NAME`, alone or after the word that names the kind of login. */
export const FROM_ENV = /^((?:[Bb]asic|[Bb]earer|[Dd]igest|[Tt]oken) +(?=env:\w+$))?env:\s*(\S+)$/;

/** Turns `Name: value` lines into headers and fetches `env:NAME` values. */
export function readHeaders(
  lines: string[],
  base: Record<string, string> = {},
  env: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  const headers: Record<string, string> = {};
  const add = (name: string, raw: string): void => {
    let value = raw;
    const [, scheme = '', variable] = FROM_ENV.exec(raw) ?? [];
    if (variable) {
      const found = env[variable];
      if (!found)
        throw new UsageError(`The header "${name}" needs the environment variable ${variable}, and it is not set.`);
      value = scheme + found;
    }
    checkHeader(name, value);
    headers[name.toLowerCase()] = value;
  };
  for (const [name, value] of Object.entries(base)) add(name, value);
  for (const line of lines) {
    const colon = line.indexOf(':');
    if (colon < 1)
      throw new UsageError('--header needs a name and a value, for example --header "Authorization: env:TOKEN".');
    add(line.slice(0, colon).trim(), line.slice(colon + 1).trim());
  }
  return headers;
}
