/** Reads the command and runs it. Returns the exit code. */

import { BrowserError } from '../core/browser.ts';
import { UsageError } from '../core/options.ts';
import { cleanText } from '../core/redact.ts';
import type { StrangerDefinition } from '../core/types.ts';
import { disarm, manyLines, oneLine } from '../report/text.ts';
import { STRANGERS } from '../strangers/index.ts';
import { VERSION } from '../version.ts';
import { loadConfig } from './config.ts';
import { demoCommand } from './demo.ts';
import { doctorCommand } from './doctor.ts';
import { explainText, helpText, listText } from './guide.ts';
import { initCommand } from './init.ts';
import { type Io, red } from './io.ts';
import { type Parsed, parse } from './options.ts';
import { NobodyThere } from './targets.ts';
import { EXIT, visitCommand } from './visit.ts';

/** Says what went wrong. Returns the exit code. */
export function complain(error: unknown, io: Io): number {
  if (error instanceof UsageError) {
    io.err(`${red(io, 'Oops.')} ${error.message}\n`);
    return EXIT.usage;
  }
  if (error instanceof NobodyThere) {
    io.err(`${red(io, 'Nobody is there.')} ${error.message}\n`);
    return EXIT.untested;
  }
  if (error instanceof BrowserError) {
    io.err(`${red(io, 'No browser.')} ${error.message}\n`);
    return EXIT.untested;
  }
  // An error can quote the page, and nobody knows what the page wants to tell the terminal or the build server.
  const details =
    process.env['DEBUG'] && error instanceof Error
      ? manyLines(String(error.stack))
      : oneLine(cleanText(String(error), 600));
  io.err(`${red(io, 'Something broke, and it was not your site.')}\n${disarm(details)}\n`);
  return EXIT.untested;
}

export async function app(argv: string[], io: Io): Promise<number> {
  try {
    const parsed = parse(argv);
    // Without anything, the config file may still say where to go.
    if (argv.length === 0 && !(await loadConfig(process.cwd())).urls?.length) parsed.command = 'help';
    return await dispatch(parsed, io);
  } catch (error) {
    return complain(error, io);
  }
}

async function dispatch(parsed: Parsed, io: Io): Promise<number> {
  switch (parsed.command) {
    case 'help':
      io.out(helpText(io));
      return EXIT.fine;
    case 'version':
      io.out(`${VERSION}\n`);
      return EXIT.fine;
    case 'list':
      io.out(listText(io, await everybody(parsed)));
      return EXIT.fine;
    case 'explain':
      io.out(explainText(parsed.args[0], io, await everybody(parsed)));
      return EXIT.fine;
    case 'init':
      return initCommand(io);
    case 'doctor':
      return doctorCommand(parsed, io);
    case 'demo':
      return demoCommand(parsed, io);
    default:
      return visitCommand(parsed, io);
  }
}

/** The twelve, and the ones this project brought along. */
async function everybody(parsed: Parsed): Promise<StrangerDefinition[]> {
  const { strangers = [] } = await loadConfig(process.cwd(), parsed.text.get('config'));
  return [...STRANGERS, ...strangers];
}
