/** Checks what somebody asked for, before anything is opened or written. */

import { readFileSync } from 'node:fs';
import { STRANGERS } from '../strangers/index.ts';
import { closest } from './closest.ts';
import { COMMON_RULES } from './common.ts';
import { isLocal } from './local.ts';
import { cleanTyped, type SavedLogin } from './redact.ts';
import type { ConsentChoice, RunOptions, StrangerDefinition, VisitOptions } from './types.ts';

export class UsageError extends Error {
  override name = 'UsageError';
}

export const CONSENT = ['accept', 'decline', 'ignore'] as const satisfies readonly ConsentChoice[];

/** The smallest and the largest number for the command line and the config file. `timeout` is in seconds. */
export const LIMITS = { maxSteps: [0, 50], parallel: [1, 12], timeout: [20, 600] } as const;

/** Complains about names, addresses, numbers and files that are wrong. */
export function checkOptions(options: RunOptions) {
  const { urls, consent, headers = {} } = options;
  if (!Array.isArray(urls) || urls.length === 0)
    throw new UsageError('There is no address to visit. "urls" needs at least one.');
  inRange('maxSteps', options.maxSteps, ...LIMITS.maxSteps);
  inRange('parallel', options.parallel, ...LIMITS.parallel);
  inRange('timeoutMs', options.timeoutMs, 1000, LIMITS.timeout[1] * 1000);
  if (consent !== undefined && !CONSENT.includes(consent))
    throw new UsageError(`"consent" can be ${CONSENT.join(', ')}, not "${consent}".`);
  for (const [name, value] of Object.entries(headers)) checkHeader(name, value);
  const strangers = invite(options);
  return {
    urls: urls.map(parseAddress),
    strangers,
    ignore: ignored(options, strangers),
    login: readLogin(options.storageState),
  };
}

function inRange(name: string, value: number | undefined, min: number, max: number): void {
  if (value !== undefined && !(Number.isInteger(value) && value >= min && value <= max))
    throw new UsageError(
      `"${name}" has to be a whole number from ${min} to ${max}, not ${typeof value === 'string' ? `"${value}"` : value}.`,
    );
}

export function checkHeader(name: string, value: unknown): void {
  if (!/^[!#$%&'*+.^_`|~\w-]+$/.test(name)) throw new UsageError(`"${name}" is not a header name.`);
  if (typeof value !== 'string') throw new UsageError(`The value of the header "${name}" has to be a text.`);
  if (/[\r\n\0]/.test(value)) throw new UsageError(`The value of the header "${name}" has a line break in it.`);
}

export function parseAddress(typed: string): URL {
  const input = String(typed).trim();
  if (input.includes('…'))
    throw new UsageError(
      'This address was shortened for a report, and "…" stands for what is missing. Use the full one.',
    );
  let url: URL;
  try {
    url = new URL(
      /^[a-z][a-z\d+.-]*:/i.test(input) && !/^[\w.-]+:\d+/.test(input) ? input : `${guessProtocol(input)}//${input}`,
    );
  } catch {
    throw new UsageError(`"${cleanTyped(input)}" is not a web address.`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:')
    throw new UsageError(`Only http and https addresses can be visited, not "${url.protocol}".`);
  if (url.username || url.password)
    throw new UsageError(
      'Please do not put a user name or password in the address. Use --storage-state or --header instead.',
    );
  return url;
}

/** Only on this computer do people usually go without a certificate. */
const guessProtocol = (input: string): string =>
  isLocal(URL.parse(`http://${input}`)?.hostname ?? '') ? 'http:' : 'https:';

/** What is wrong with the id of a stranger, if anything. Pictures are named after their visitor, so some are taken. */
export function problemWithId(id: unknown): string | undefined {
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{0,40}$/.test(id))
    return `"${id}" is not a good id. Use lower-case letters, digits and dashes.`;
  return /^you$|-(again|you)$/.test(id) ? `The id "${id}" is taken. Choose another one.` : undefined;
}

function invite(options: RunOptions): StrangerDefinition[] {
  const plusOnes = options.plusOnes ?? [];
  for (const { id } of plusOnes) {
    const problem = problemWithId(id);
    if (problem) throw new UsageError(problem);
  }
  const everyone = [...STRANGERS, ...plusOnes];
  const ids = new Set(everyone.map((s) => s.id));
  if (ids.size !== everyone.length) throw new UsageError('Two strangers have the same id.');
  for (const id of [...(options.only ?? []), ...(options.skip ?? [])])
    if (!ids.has(id))
      throw new UsageError(`There is no stranger called "${id}".${hint(id, ids, 'list" to meet them')}`);
  const chosen = everyone.filter(
    (s) => (!options.only || options.only.includes(s.id)) && !options.skip?.includes(s.id),
  );
  if (chosen.length === 0) throw new UsageError('Nobody is left to send.');
  return chosen;
}

function hint(typed: string, known: Iterable<string>, otherwise: string): string {
  const near = closest(typed, [...known]);
  return near ? ` Did you mean "${near}"?` : ` Run "12strangers ${otherwise}.`;
}

function ignored(options: RunOptions, strangers: StrangerDefinition[]): Set<string> {
  const known = new Set(
    [...COMMON_RULES, ...[...STRANGERS, ...strangers].flatMap((s) => s.rules ?? [])].map((rule) => rule.id),
  );
  for (const id of options.ignore ?? [])
    if (!known.has(id))
      throw new UsageError(`There is no rule called "${id}".${hint(id, known, 'explain" to see them all')}`);
  return new Set(options.ignore);
}

/** Playwright would only notice a missing or broken file once the visitors are on their way. */
function readLogin(file: string | undefined): SavedLogin {
  if (file === undefined) return {};
  try {
    const login = JSON.parse(readFileSync(file, 'utf8')) as SavedLogin;
    if (Array.isArray(login.cookies) && Array.isArray(login.origins)) return login;
  } catch {
    // The sentence below says it all.
  }
  throw new UsageError(
    `There is no saved login in ${file}. Playwright writes one with context.storageState({ path }).`,
  );
}

/** Fills in what nobody asked for. */
export function settingsFrom(options: RunOptions): VisitOptions {
  return {
    timeoutMs: options.timeoutMs ?? 90_000,
    maxSteps: options.maxSteps ?? 8,
    consent: options.consent ?? 'accept',
    allowWrites: options.allowWrites ?? false,
    headers: options.headers ?? {},
    ...(options.shotsDir ? { shotsDir: options.shotsDir } : {}),
    ...(options.waitFor ? { waitFor: options.waitFor } : {}),
    ...(options.storageState ? { storageState: options.storageState } : {}),
    ...(options.fakeInternet ? { fakeInternet: options.fakeInternet } : {}),
  };
}
