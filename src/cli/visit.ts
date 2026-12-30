/** The main command: send everybody, write the report, say how it went. */

import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { CONSENT, checkOptions, LIMITS, UsageError } from '../core/options.ts';
import { run } from '../core/run.ts';
import { listOf } from '../core/sentences.ts';
import type { FakeInternet, Report, RunOptions, Severity } from '../core/types.ts';
import { FORMATS, type Format, isFormat } from '../report/formats.ts';
import { renderAgent, renderJson, renderTerminal } from '../report/index.ts';
import { oneLine } from '../report/text.ts';
import { openBaseline } from './baseline.ts';
import { type Config, FAIL_ON, type FailOn, FROM_ENV, loadConfig, readHeaders } from './config.ts';
import { claimFolder, prepareFolder, writeReport } from './files.ts';
import type { Io } from './io.ts';
import { choiceFrom, numberFrom, type Parsed } from './options.ts';
import { showProgress } from './progress.ts';
import { openTargets, shortPath, waitForServer } from './targets.ts';

export const EXIT = { fine: 0, findings: 1, usage: 2, untested: 3 } as const;

export async function visitCommand(parsed: Parsed, io: Io, folder = process.cwd()): Promise<number> {
  const config = await loadConfig(folder, parsed.text.get('config'));
  const inputs = parsed.args.length > 0 ? parsed.args : (config.urls ?? []);
  if (inputs.length === 0) throw new UsageError('Where should they go? Try: npx 12strangers https://your-site.com');
  const targets = await openTargets(inputs, folder);
  try {
    const wait = numberFrom(parsed, 'wait', 1, 600);
    if (wait) await waitForServer(targets.urls, wait);
    const code = await sendEverybody({ urls: targets.urls, names: targets.names, parsed, config, io, folder });
    const kept = targets.kept();
    if (kept.length > 0 && !parsed.flags.has('quiet'))
      io.err(
        `The page asked for ${listOf(kept.map(oneLine))}, and I kept that back. With a single file, I only hand out the styles, scripts, pictures, fonts, sounds and films around it. If the page needs more, start a web server in its folder and give me the address.\n`,
      );
    return code;
  } finally {
    await targets.close();
  }
}

export interface Trip {
  urls: string[];
  /** What was typed for each address, when that was not the address itself. */
  names?: (string | undefined)[];
  parsed: Parsed;
  config: Config;
  io: Io;
  folder: string;
  fakeInternet?: FakeInternet;
  /** Findings are what this run is for, so they are no reason to fail. */
  forgives?: boolean;
}

export async function sendEverybody(trip: Trip): Promise<number> {
  let release: (() => void) | undefined;
  try {
    return await visitAndReport(trip, (give) => {
      release = give;
    });
  } finally {
    release?.();
  }
}

async function visitAndReport(trip: Trip, onClaim: (release: () => void) => void): Promise<number> {
  const { urls, names, parsed, config, io, folder, fakeInternet } = trip;
  const { flags, lists, text } = parsed;
  const outFolder = resolve(folder, text.get('out') ?? config.out ?? '12strangers-report');
  const formats = formatsFrom(lists.get('format') ?? config.format ?? []);
  const failOn: FailOn = choiceFrom(parsed, 'fail-on', FAIL_ON) ?? config.failOn ?? 'turned-away';
  const isUpdate = flags.has('update-baseline');
  const baselineFile = text.get('baseline') ?? config.baseline;
  if (isUpdate && !baselineFile)
    throw new UsageError('--update-baseline needs --baseline <file>, so I know where to write.');
  const baseline = baselineFile ? openBaseline(folder, baselineFile, isUpdate) : undefined;

  const options = runOptions({ urls, parsed, config, folder });
  checkOptions(options);
  if (baselineFile) keepApart(resolve(folder, baselineFile), outFolder, baselineFile);
  let tidyUp: (() => void) | undefined = prepareFolder(outFolder, formats, config.strangers);
  onClaim(claimFolder(outFolder));
  const progress = flags.has('quiet') ? undefined : showProgress(io);
  let report: Report;
  try {
    report = await run({
      ...options,
      ...(baseline ? { baseline: baseline.entries } : {}),
      shotsDir: join(outFolder, 'shots'),
      ...(names ? { targets: names } : {}),
      ...(fakeInternet ? { fakeInternet } : {}),
      onEvent: (event) => {
        // The first event comes when the browser is up and before the first picture is taken.
        tidyUp?.();
        tidyUp = undefined;
        progress?.onEvent(event);
      },
    });
  } finally {
    progress?.stop();
  }
  const again = sameAgain(parsed, folder);
  if (again.length > 0) report.options = again;
  const { files, problems } = await writeReport(report, outFolder, formats, {
    browser: options,
    strict: failOn === 'struggled',
  });

  if (flags.has('json')) io.out(renderJson(report));
  else if (flags.has('agent')) io.out(renderAgent(report));
  else if (!flags.has('quiet')) {
    const shown = [...files.values()]
      .filter((file) => !file.endsWith('report.json'))
      .map((file) => shortest(folder, file));
    io.out(renderTerminal(report, { color: io.color, unicode: io.unicode, width: io.width, files: shown }));
  }
  // The result comes first. It took a while, and a full disk does not make it less true.
  for (const { text } of problems) io.err(`${text}\n`);
  if (isUpdate && baseline) io.err(`${baseline.update(report, options.ignore)}\n`);
  const html = files.get('html');
  if (flags.has('open') && html) openFile(html);
  const result = exitCode(report, failOn);
  const code = result === EXIT.findings && (isUpdate || trip.forgives) ? EXIT.fine : result;
  // Nobody waits for the card. A build that reads one of the others has to know that it is missing.
  return code === EXIT.fine && problems.some(({ format }) => format !== 'card') ? EXIT.usage : code;
}

/** The baseline would replace the report that was just written, or the other way round. */
function keepApart(baseline: string, outFolder: string, typed: string): void {
  const reports = Object.values(FORMATS).map(({ file }) => join(outFolder, file).toLowerCase());
  if (reports.includes(baseline.toLowerCase()))
    throw new UsageError(`${typed} is where the report goes. Choose another name for the baseline.`);
}

function runOptions({ urls, parsed, config, folder }: Pick<Trip, 'urls' | 'parsed' | 'config' | 'folder'>): RunOptions {
  const { flags, lists, text } = parsed;
  const consent = choiceFrom(parsed, 'consent', CONSENT) ?? config.consent;
  const only = lists.get('only') ?? config.only;
  const skip = lists.get('skip') ?? config.skip;
  const ignore = lists.get('ignore') ?? config.ignore;
  const maxSteps = numberFrom(parsed, 'max-steps', ...LIMITS.maxSteps) ?? config.maxSteps;
  const seconds = numberFrom(parsed, 'timeout', ...LIMITS.timeout) ?? config.timeout;
  const parallel = numberFrom(parsed, 'parallel', ...LIMITS.parallel) ?? config.parallel;
  const waitFor = text.get('wait-for') ?? config.waitFor;
  const storageState = text.get('storage-state') ?? config.storageState;
  const browser = text.get('browser') ?? config.browser;
  return {
    urls,
    headers: readHeaders(lists.get('header') ?? [], config.headers),
    ...(only ? { only } : {}),
    ...(skip ? { skip } : {}),
    ...(ignore ? { ignore } : {}),
    ...(config.strangers ? { plusOnes: config.strangers } : {}),
    ...(consent ? { consent } : {}),
    ...(maxSteps === undefined ? {} : { maxSteps }),
    ...(seconds ? { timeoutMs: seconds * 1000 } : {}),
    ...(parallel ? { parallel } : {}),
    ...(waitFor ? { waitFor } : {}),
    ...(storageState ? { storageState: resolve(folder, storageState) } : {}),
    ...(browser ? { browser } : {}),
    allowWrites: flags.has('allow-writes') || config.allowWrites === true,
    headed: flags.has('headed'),
    noSandbox: flags.has('no-sandbox'),
  };
}

/** Options that change what happens during a visit. What a run prints or writes does not matter for the next one. */
const CHANGES_THE_VISIT = [
  'config',
  'header',
  'storage-state',
  'wait-for',
  'consent',
  'max-steps',
  'allow-writes',
  'ignore',
  'browser',
  'timeout',
  'no-sandbox',
];

/** Their values are files, and a full path often contains somebody's name. */
const FILES = new Set(['config', 'storage-state']);

/** What was typed, to be typed again. Whoever gets the report must not get a token from it. */
export function sameAgain({ flags, lists, text }: Parsed, folder = process.cwd()): string[] {
  return CHANGES_THE_VISIT.flatMap((name) => {
    if (flags.has(name)) return [`--${name}`];
    const list = lists.get(name);
    const value = text.get(name) ?? list?.join(',');
    // A browser in somebody's own folder: the report should not have their name in it.
    if (name === 'browser' && value?.toLowerCase().includes(homedir().toLowerCase())) return ['--browser', '<path>'];
    const values =
      name === 'header'
        ? (list ?? []).map(withoutSecret)
        : [FILES.has(name) ? value && shortPath(folder, value) : value];
    return values.flatMap((value) => {
      if (value === undefined) return [];
      // A value with a dash in front would be read as an option.
      return value.startsWith('-') ? [`--${name}=${value}`] : [`--${name}`, value];
    });
  });
}

function withoutSecret(header: string): string {
  const colon = header.indexOf(':');
  const value = header.slice(colon + 1).trim();
  return FROM_ENV.test(value) ? header : `${header.slice(0, colon)}: <value>`;
}

function formatsFrom(names: string[]): Format[] {
  return names.map((name) => {
    if (isFormat(name)) return name;
    throw new UsageError(`--format can be ${Object.keys(FORMATS).join(', ')}, not "${name}".`);
  });
}

/** Only findings that are new count. A page nobody could test is never a success. */
export function exitCode(report: Report, failOn: FailOn): number {
  if (report.pages.some(({ normal, visits }) => !normal.ok || visits.every((visit) => visit.verdict === 'unsure')))
    return EXIT.untested;
  if (failOn === 'never') return EXIT.fine;
  const serious: Severity[] = failOn === 'struggled' ? ['blocker', 'friction'] : ['blocker'];
  const failed = report.pages.some((page) =>
    page.visits.some((visit) => visit.findings.some((finding) => serious.includes(finding.severity) && !finding.known)),
  );
  return failed ? EXIT.findings : EXIT.fine;
}

function shortest(folder: string, file: string): string {
  const short = relative(folder, file);
  return short.startsWith('..') ? file : short;
}

/** Opens a file with the program the system uses for it. No shell, so the path cannot run anything. */
function openFile(path: string): void {
  const [command, ...args] =
    process.platform === 'win32'
      ? ['explorer.exe', path]
      : process.platform === 'darwin'
        ? ['open', path]
        : ['xdg-open', path];
  if (!command) return;
  const child = spawn(command, args, { detached: true, stdio: 'ignore' });
  child.on('error', () => undefined);
  child.unref();
}
