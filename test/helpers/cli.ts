/**
 * Starts the command line tool the way people do: as a process of its own, in a
 * folder of its own, with nothing but pipes to talk to.
 *
 *   await inFolder('baseline', async (folder) => {
 *     const { code, out } = await cli(folder, [site.url, '--only', 'blocker']);
 *   });
 *
 * A real process has the real internet, so pages for `cli` and `start` may only name
 * addresses on this computer. A page with a tracker on it is a job for `command`.
 */

import { type ChildProcess, spawn } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../../src/cli/config.ts';
import { parse } from '../../src/cli/options.ts';
import { openTargets } from '../../src/cli/targets.ts';
import { sendEverybody } from '../../src/cli/visit.ts';
import { emptyFolder, listenIn, sweep } from './fakes.ts';
import { fakeInternet, type HostAnswer } from './site.ts';

const MAIN = fileURLToPath(new URL('../../src/cli/main.ts', import.meta.url));

/** The tool looks at these to find out where it runs. A test decides that for itself. */
const MOODS =
  /^(NO_COLOR|FORCE_COLOR|TERM|TERM_PROGRAM|COLORTERM|WT_SESSION|MSYSTEM|ConEmuTask|CI|GITHUB_.*|DEBUG|NODE_OPTIONS|NODE_TEST_CONTEXT)$/i;

export interface Ran {
  /** Exit code, or null when the process was ended from outside. */
  code: number | null;
  out: string;
  err: string;
  /** Both, for the message of a failed assertion. */
  all: string;
}

export interface Running {
  child: ChildProcess;
  done: Promise<Ran>;
}

export function start(folder: string, args: string[], env: Record<string, string> = {}): Running {
  const inherited = Object.entries(process.env).filter(([name]) => !MOODS.test(name));
  const child = spawn(process.execPath, [MAIN, ...args], {
    cwd: folder,
    env: { ...Object.fromEntries(inherited), ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  let err = '';
  child.stdout?.setEncoding('utf8').on('data', (text: string) => {
    out += text;
  });
  child.stderr?.setEncoding('utf8').on('data', (text: string) => {
    err += text;
  });
  // Nothing in here should take this long. The browser goes away together with the process.
  const patience = setTimeout(() => child.kill('SIGKILL'), 110_000);
  const done = new Promise<Ran>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) => {
      clearTimeout(patience);
      resolve(ranWith(code, out, err));
    });
  });
  return { child, done };
}

export const cli = (folder: string, args: string[], env?: Record<string, string>): Promise<Ran> =>
  start(folder, args, env).done;

const ranWith = (code: number | null, out: string, err: string): Ran => ({
  code,
  out,
  err,
  all: `exit code ${code}\n--- stdout\n${out}\n--- stderr\n${err}`,
});

/** The main command without a process of its own, and with a made-up internet around it. */
export async function command(folder: string, args: string[], hosts: Record<string, HostAnswer> = {}): Promise<Ran> {
  const io = listenIn();
  const parsed = parse(args);
  const config = await loadConfig(folder, undefined);
  const { urls, names, close } = await openTargets(parsed.args, folder);
  try {
    const code = await sendEverybody({ urls, names, parsed, config, io, folder, fakeInternet: fakeInternet(hosts) });
    return ranWith(code, io.said.out, io.said.err);
  } finally {
    await close();
  }
}

/** Gives `work` a new folder and removes it afterwards. */
export async function inFolder<T>(name: string, work: (folder: string) => Promise<T>): Promise<T> {
  const folder = emptyFolder(name);
  try {
    return await work(folder);
  } finally {
    sweep(folder);
  }
}

/** Every file in a folder and below, with its content. Paths have forward slashes. */
export function filesBelow(folder: string): Map<string, Buffer> {
  const files = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
  return new Map(
    files
      .map((entry) => join(entry.parentPath, entry.name))
      .sort()
      .map((path) => [relative(folder, path).replaceAll('\\', '/'), readFileSync(path)]),
  );
}
